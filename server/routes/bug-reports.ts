import { Router } from "express";
import { db } from "../db/index.js";
import { bugReports } from "../db/schema.js";
import { requireAuth, type AuthRequest } from "../lib/auth-middleware.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = Router();

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_PAGE_URL_LENGTH = 2000;
/** How much of the description stands in for a missing title. */
const DERIVED_TITLE_LENGTH = 80;

// requireAuth only, with no requireOrg: the thing being reported may be the
// reason the caller has no active organisation, and a broken org context must
// not be the one bug that cannot be reported.
router.post("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, description, pageUrl } = req.body ?? {};

    if (typeof description !== "string" || !description.trim()) {
      res.status(400).json({ error: "A description is required" });
      return;
    }

    const trimmedDescription = description.trim().slice(0, MAX_DESCRIPTION_LENGTH);
    const trimmedTitle = typeof title === "string" ? title.trim() : "";
    const resolvedTitle = (
      trimmedTitle || trimmedDescription.slice(0, DERIVED_TITLE_LENGTH)
    ).slice(0, MAX_TITLE_LENGTH);

    const [created] = await db
      .insert(bugReports)
      .values({
        id: crypto.randomUUID(),
        organizationId: req.organizationId ?? null,
        userId: req.userId!,
        title: resolvedTitle,
        description: trimmedDescription,
        pageUrl:
          typeof pageUrl === "string" && pageUrl.trim()
            ? pageUrl.trim().slice(0, MAX_PAGE_URL_LENGTH)
            : null,
      })
      .returning({
        id: bugReports.id,
        title: bugReports.title,
        created_at: bugReports.createdAt,
      });

    res.status(201).json({ success: true, bug_report: created });
  } catch (error) {
    sendRouteError(res, error, "POST /api/bug-reports", "Failed to submit bug report");
  }
});

export default router;
