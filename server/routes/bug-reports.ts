import { Router, type RequestHandler, type Response } from "express";
import multer from "multer";
import { accountDb } from "../db/index.js";
import { bugReports } from "../db/schema.js";
import { takeBugReportSlot } from "../lib/rate-limit.js";
import { membershipOf, requireAuth, type AuthRequest } from "../lib/auth-middleware.js";
import { jsonBody, rejectNulBytes } from "../lib/nul-byte-guard.js";
import { sendRouteError, sendTooMany } from "../lib/route-errors.js";
import { MAX_SCREENSHOT_BYTES } from "../../shared/limits.js";
import { count, eq, sql } from "drizzle-orm";

const router = Router();

const MAX_BUG_REPORTS_PER_ORGANIZATION = 500;
/** Nothing deletes a report, so without this one member could use up the organisation's for good. */
const MAX_BUG_REPORTS_PER_USER = 100;

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_PAGE_URL_LENGTH = 2000;
const DERIVED_TITLE_LENGTH = 80;

/** Raw file bytes one account may store. Per account, so it holds without an organisation. */
const MAX_SCREENSHOT_BYTES_PER_USER = 50 * 1024 * 1024;
/**
 * For all accounts together: anyone can make more accounts, and a full disk stops everybody.
 * shortcut: fixed, and only the operator can delete reports; make it a setting when a deployment needs another size.
 */
const MAX_SCREENSHOT_BYTES_TOTAL = 2 * 1024 ** 3;
/** Counts rows from before the size was stored by the length of their base64 text. */
const STORED_BYTES = sql<number>`coalesce(sum(coalesce(${bugReports.screenshotSize}, length(${bugReports.screenshotData}) * 3 / 4)), 0)`;
const screenshotUpload = multer({
  storage: multer.memoryStorage(),
  // The text parts need a bound too: multer's defaults are 1 MiB per field and any number of
  // fields, all buffered. The form sends three short ones.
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
      res.status(413).json({ error: `Screenshot must be ${MAX_SCREENSHOT_BYTES / (1024 * 1024)} MB or smaller` });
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
    sendTooMany(res, slot);
    return;
  }
  next();
};

// requireAuth only, with no requireOrg: the thing being reported may be the
// reason the caller has no active organisation, and a broken org context must
// not be the one bug that cannot be reported.
router.post("/", requireAuth, limitReports, jsonBody("1mb"), parseScreenshot, rejectNulBytes, async (req: AuthRequest, res: Response) => {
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
    const membership = req.organizationId ? await membershipOf(req.userId!, req.organizationId) : undefined;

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
    // overshoot a cap. Always user, organisation, then everybody, so they cannot deadlock.
    const organizationId = reportValues.organizationId;
    const created = await accountDb.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${req.userId!}))`);
      if (organizationId) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${organizationId}))`);

      const [{ own }] = await tx
        .select({ own: count() })
        .from(bugReports)
        .where(eq(bugReports.userId, req.userId!));
      if (own >= MAX_BUG_REPORTS_PER_USER) {
        return { refusal: `You have reached the maximum of ${MAX_BUG_REPORTS_PER_USER} bug reports` };
      }

      if (organizationId) {
        const [{ reports }] = await tx
          .select({ reports: count() })
          .from(bugReports)
          .where(eq(bugReports.organizationId, organizationId));
        if (reports >= MAX_BUG_REPORTS_PER_ORGANIZATION) {
          return {
            refusal: `Your organization has reached the maximum of ${MAX_BUG_REPORTS_PER_ORGANIZATION} bug reports`,
          };
        }
      }

      if (req.file) {
        const [{ total }] = await tx
          .select({ total: STORED_BYTES })
          .from(bugReports)
          .where(eq(bugReports.userId, req.userId!));
        if (Number(total) + screenshotSize! > MAX_SCREENSHOT_BYTES_PER_USER) {
          return { refusal: "Screenshot storage quota exceeded" };
        }

        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bug-report-screenshots'))`);
        const [everybody] = await tx.select({ total: STORED_BYTES }).from(bugReports);
        if (Number(everybody.total) + screenshotSize! > MAX_SCREENSHOT_BYTES_TOTAL) {
          return { refusal: "No more screenshots can be stored. Send the report without a screenshot." };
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
