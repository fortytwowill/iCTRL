import { Router, type RequestHandler } from "express";
import multer from "multer";
import { accountDb } from "../db/index.js";
import { bugReports, member } from "../db/schema.js";
import { takeBugReportSlot } from "../lib/rate-limit.js";
import { requireAuth, type AuthRequest } from "../lib/auth-middleware.js";
import { sendRouteError } from "../lib/route-errors.js";
import { and, count, eq, isNull, sql } from "drizzle-orm";

const router = Router();

/** Per organisation; a reporter with no organisation gets the same number of their own. */
const MAX_BUG_REPORTS = 500;

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_PAGE_URL_LENGTH = 2000;
/** How much of the description stands in for a missing title. */
const DERIVED_TITLE_LENGTH = 80;

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
/** Total screenshot bytes (raw file bytes; stored base64 is ~4/3x) one
 *  account may store (issue #69). Keyed by user so it holds without an
 *  organisation; DB-backed sum under a per-user advisory lock so it holds
 *  across instances and concurrent requests. */
const MAX_SCREENSHOT_BYTES_PER_USER = 50 * 1024 * 1024;
const screenshotUpload = multer({
  storage: multer.memoryStorage(),
  // fieldSize/fields/parts bound the non-file parts too: multer defaults
  // (1 MiB per field, unlimited count) let one request buffer tens of MB
  // of text fields that are only sliced after parsing. The legitimate
  // form sends three short text fields (title, description, pageUrl).
  limits: {
    fileSize: MAX_SCREENSHOT_BYTES,
    files: 1,
    fieldSize: 64 * 1024,
    fields: 10,
    parts: 12,
  },
});

/** Identify an image by magic bytes; the multipart mimetype header is client-supplied and never trusted. */
function sniffScreenshotMime(buf: Buffer): string | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  )
    return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 6 &&
    (buf.toString("ascii", 0, 6) === "GIF87a" || buf.toString("ascii", 0, 6) === "GIF89a")
  )
    return "image/gif";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  return null;
}

const parseScreenshot: RequestHandler = (req, res, next) => {
  screenshotUpload.single("screenshot")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Screenshot must be 5 MB or smaller" });
    } else if (
      err instanceof multer.MulterError &&
      (err.code === "LIMIT_FIELD_VALUE" ||
        err.code === "LIMIT_FIELD_COUNT" ||
        err.code === "LIMIT_PART_COUNT")
    ) {
      res.status(413).json({ error: "Bug report is too large" });
    } else {
      res.status(400).json({ error: "Invalid screenshot upload" });
    }
  });
};

// Before the upload is read, so a refused report costs nothing.
const limitReports: RequestHandler = (req: AuthRequest, res, next) => {
  const slot = takeBugReportSlot(req.userId!);
  if ("refusal" in slot) {
    res.set("Retry-After", String(slot.retryAfter));
    res.status(429).json({ error: slot.refusal });
    return;
  }
  next();
};

// requireAuth only, with no requireOrg: the thing being reported may be the
// reason the caller has no active organisation, and a broken org context must
// not be the one bug that cannot be reported.
router.post("/", requireAuth, limitReports, parseScreenshot, async (req: AuthRequest, res) => {
  try {
    const { title, description, pageUrl } = req.body ?? {};

    if (typeof description !== "string" || !description.trim()) {
      res.status(400).json({ error: "A description is required" });
      return;
    }

    const trimmedDescription = description.trim().slice(0, MAX_DESCRIPTION_LENGTH);
    const trimmedTitle = typeof title === "string" ? title.trim() : "";
    const resolvedTitle = (trimmedTitle || trimmedDescription.slice(0, DERIVED_TITLE_LENGTH)).slice(
      0,
      MAX_TITLE_LENGTH,
    );

    let screenshotMime: string | null = null;
    let screenshotData: string | null = null;
    let screenshotSize: number | null = null;
    if (req.file) {
      const mime = sniffScreenshotMime(req.file.buffer);
      if (!mime) {
        res.status(400).json({ error: "Screenshot must be a PNG, JPEG, WebP or GIF image" });
        return;
      }
      screenshotMime = mime;
      screenshotData = req.file.buffer.toString("base64");
      screenshotSize = req.file.buffer.length;
    }

    // Removal leaves the organisation on the live session, so check before filing under it.
    const [membership] = req.organizationId
      ? await accountDb
          .select({ role: member.role })
          .from(member)
          .where(and(eq(member.userId, req.userId!), eq(member.organizationId, req.organizationId)))
          .limit(1)
      : [];

    const reportValues = {
      id: crypto.randomUUID(),
      organizationId: membership ? req.organizationId! : null,
      userId: req.userId!,
      title: resolvedTitle,
      description: trimmedDescription,
      pageUrl:
        typeof pageUrl === "string" && pageUrl.trim() ? pageUrl.trim().slice(0, MAX_PAGE_URL_LENGTH) : null,
      screenshotMime,
      screenshotData,
      screenshotSize,
    };
    const returning = {
      id: bugReports.id,
      title: bugReports.title,
      created_at: bugReports.createdAt,
    };

    // Count, sum and insert run under advisory locks so concurrent requests cannot
    // overshoot either cap. User lock first, always, so the two cannot deadlock.
    const organizationId = reportValues.organizationId;
    const created = await accountDb.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${req.userId!}))`);
      if (organizationId) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`);

      const [{ reports }] = await tx
        .select({ reports: count() })
        .from(bugReports)
        .where(
          organizationId
            ? eq(bugReports.organizationId, organizationId)
            : and(isNull(bugReports.organizationId), eq(bugReports.userId, req.userId!)),
        );
      if (reports >= MAX_BUG_REPORTS) {
        return {
          refusal: `${organizationId ? "Your organization has" : "You have"} reached the maximum of ${MAX_BUG_REPORTS} bug reports`,
        };
      }

      if (req.file) {
        // The sum counts NULL-size legacy rows by their base64 data length instead of 0.
        const [{ total }] = await tx
          .select({
            total: sql<number>`coalesce(sum(coalesce(${bugReports.screenshotSize}, length(${bugReports.screenshotData}) * 3 / 4)), 0)`,
          })
          .from(bugReports)
          .where(eq(bugReports.userId, req.userId!));
        if (Number(total) + screenshotSize! > MAX_SCREENSHOT_BYTES_PER_USER) {
          return { refusal: "Screenshot storage quota exceeded" };
        }
      }

      const [row] = await tx.insert(bugReports).values(reportValues).returning(returning);
      return { row };
    });
    if ("refusal" in created) {
      res.status(429).json({ error: created.refusal });
      return;
    }

    res.status(201).json({ success: true, bug_report: created.row });
  } catch (error) {
    sendRouteError(res, error, "POST /api/bug-reports", "Failed to submit bug report");
  }
});

export default router;
