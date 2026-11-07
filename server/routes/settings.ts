import { Router, type Response } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { cached, invalidateCache } from "../lib/cache.js";
import { requireOrgAdmin } from "./users.js";

const router = Router();

const ABC_THRESHOLDS_KEY = "abcThresholds";
const DEFAULT_ABC_THRESHOLDS = { A: 10, B: 15, C: 20 };

/**
 * settings.value is JSON text so one table can hold a scalar (the Projects
 * label) or an object (ABC thresholds) without a column per setting. A row
 * written before that convention — or by hand — may hold a bare string that is
 * not valid JSON, so a parse failure yields the raw text instead of failing the
 * whole request and blanking every other setting the page needs.
 */
function parseSettingValue(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/**
 * Upsert rather than delete-and-reinsert: PUT /api/settings is given only the
 * keys the caller is changing (useUpdateProjectLabel sends one), so untouched
 * keys must survive. The unique index on (organization_id, key) is the conflict
 * target.
 */
async function upsertSettings(
  organizationId: string,
  entries: [string, unknown][],
): Promise<void> {
  for (const [key, value] of entries) {
    const encoded = JSON.stringify(value ?? null);
    await db
      .insert(settings)
      .values({
        id: randomUUID(),
        organizationId,
        key,
        value: encoded,
      })
      .onConflictDoUpdate({
        target: [settings.organizationId, settings.key],
        set: { value: encoded, updatedAt: new Date() },
      });
  }
}

async function readSetting(organizationId: string, key: string): Promise<unknown> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.organizationId, organizationId), eq(settings.key, key)));
  return row ? parseSettingValue(row.value) : undefined;
}

/**
 * Bounds and ordering for the ABC thresholds.
 *
 * Each value is the percentage of optimal inventory at which an item of that
 * class is flagged low (`isLowStock` in src/types/inventory.ts), so a
 * percentage outside 1..100 is not a policy at all: 0 never flags anything, and
 * 500 flags every item holding less than five times its optimal stock. The
 * numbers were only coerced, with no bound applied, so
 * `POST /api/settings/abc-thresholds` with `A=500, B=-20, C=0` answered 200.
 *
 * The ordering rule follows from how the numbers are used rather than from the
 * letters: a *higher* percentage flags an item sooner. A-class lines are the few
 * high-value ones, watched most closely and run on the smallest cushion, which
 * is why the shipped defaults rise 10/15/20 from A to C. `A=90, B=50, C=5`
 * inverts that — every A-class item then reads as low below 90% of optimal — so
 * A may not sit above B, nor B above C. Three equal percentages are a
 * deliberate single policy and stay allowed.
 */
const MIN_THRESHOLD_PERCENT = 1;
const MAX_THRESHOLD_PERCENT = 100;

const thresholdPercent = z.coerce
  .number({ invalid_type_error: `must be a percentage between ${MIN_THRESHOLD_PERCENT} and ${MAX_THRESHOLD_PERCENT}` })
  .min(MIN_THRESHOLD_PERCENT, `must be at least ${MIN_THRESHOLD_PERCENT}%`)
  .max(MAX_THRESHOLD_PERCENT, `must not exceed ${MAX_THRESHOLD_PERCENT}%`);

const abcThresholdsSchema = z
  .object({ A: thresholdPercent, B: thresholdPercent, C: thresholdPercent })
  .superRefine((thresholds, ctx) => {
    if (thresholds.A > thresholds.B) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Threshold A (${thresholds.A}%) must not be higher than B (${thresholds.B}%): an A-class item runs on the tightest cushion.`,
      });
    }
    if (thresholds.B > thresholds.C) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Threshold B (${thresholds.B}%) must not be higher than C (${thresholds.C}%): a C-class item carries the widest cushion.`,
      });
    }
  });

/** `A: must not exceed 100%` — the class first, so the client can say which. */
function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid ABC thresholds";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

/**
 * A stored row may predate the rule above — the endpoint used to accept
 * `A=500, B=-20, C=0` — so a trio that breaks it is read back as the shipped
 * default rather than handed to `isLowStock`. Wholesale, not field by field:
 * the ordering rule is a property of the three together.
 */
function readableThresholds(stored: unknown): { A: number; B: number; C: number } {
  const parsed = abcThresholdsSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_ABC_THRESHOLDS;
}

/**
 * Keys that this generic endpoint must never read or write.
 *
 * The settings table is a single key/value store, so a route that returns
 * "every row for the organisation" will happily hand out the outbound mail
 * credentials too — and `useSettings()` calls this on ordinary pages just to
 * read the Projects label, which put the Resend API key in every member's
 * browser. These keys are served only by their own hardened routes.
 */
const PROTECTED_KEYS = new Set(["email"]);

/**
 * The organisation's own switch for the Puter AI integration. Absent means
 * off: the Privacy page and the environment-variable reference both describe
 * the integration as opt-in, so the stored default has to agree with them.
 */
export const AI_ASSISTANT_KEY = "ai_assistant_enabled";

/**
 * Reported by the server, never stored and never writable: whether the
 * deployment permits the integration at all.
 *
 * Two gates, because they answer to different people. The operator decides
 * whether a third-party script may run in this deployment's origin at all
 * (PUTER_AI_ENABLED, which docs/reference/environment-variables.md
 * documents); each organisation then decides whether to use it. The client
 * needs both to know what to render, and serving them from one response is
 * what lets the Settings switch say which of the two is refusing.
 */
export const AI_ASSISTANT_AVAILABLE_KEY = "ai_assistant_available";

/** Deployment-wide gate. Unset means off, matching `.env.example`. */
export function aiAssistantAllowedByDeployment() {
  return process.env.PUTER_AI_ENABLED === "true";
}

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    // Config data, read on nearly every page load and written rarely: served
    // from a 30 s cache and dropped by the PUT below, so a stale answer lives
    // at most one TTL — and none after a write.
    const flat = await cached(`settings:${req.organizationId!}`, 30_000, async () => {
      const rows = await db
        .select({ key: settings.key, value: settings.value })
        .from(settings)
        .where(eq(settings.organizationId, req.organizationId!));

      const loaded: Record<string, unknown> = {};
      for (const row of rows) {
        if (PROTECTED_KEYS.has(row.key)) continue;
        loaded[row.key] = parseSettingValue(row.value);
      }

      // Both AI keys are answered here rather than left undefined, so the client
      // never has to guess what an absent key means. Absent organisation choice
      // is off, which is what the Privacy page promises.
      loaded[AI_ASSISTANT_KEY] = loaded[AI_ASSISTANT_KEY] === true;
      // Written last, so a stored row of the same name cannot shadow the
      // deployment's answer.
      loaded[AI_ASSISTANT_AVAILABLE_KEY] = aiAssistantAllowedByDeployment();
      return loaded;
    });

    res.json(flat);
  } catch (error) {
    console.error("GET /api/settings failed", error);
    res.status(500).json({ error: "Failed to fetch settings" });
  }
});

router.put("/", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      res.status(400).json({ error: "Body must be an object of key/value pairs" });
      return;
    }

    // organizationId arrives on some client payloads as a routing hint; the org
    // always comes from the session, never from the body.
    const entries = Object.entries(body as Record<string, unknown>).filter(
      ([key]) => key !== "organizationId" && key !== "orgId",
    );

    // Writing `email` here would replace the stored config wholesale, which is
    // how a member could point the organisation's outbound mail at their own
    // Resend account and read every invitation link it sends.
    const protectedWrite = entries.find(([key]) => PROTECTED_KEYS.has(key));
    if (protectedWrite) {
      res.status(403).json({
        error: `The "${protectedWrite[0]}" setting is managed by its own endpoint`,
      });
      return;
    }

    // The deployment gate is the operator's, not the organisation's. Storing a
    // row of that name would be read back as the deployment's answer on the
    // next GET if the ordering there ever changed, so it is refused outright.
    if (entries.some(([key]) => key === AI_ASSISTANT_AVAILABLE_KEY)) {
      res.status(403).json({
        error: `"${AI_ASSISTANT_AVAILABLE_KEY}" is set by the deployment, not by an organization`,
      });
      return;
    }

    // Anything but a real boolean here would end up truthy in the client and
    // silently switch a third-party script on.
    const aiEntry = entries.find(([key]) => key === AI_ASSISTANT_KEY);
    if (aiEntry && typeof aiEntry[1] !== "boolean") {
      res.status(400).json({ error: `"${AI_ASSISTANT_KEY}" must be true or false` });
      return;
    }
    if (aiEntry?.[1] === true && !aiAssistantAllowedByDeployment()) {
      res.status(403).json({
        error: "The AI assistant is disabled for this deployment (PUTER_AI_ENABLED)",
      });
      return;
    }

    if (entries.length === 0) {
      res.status(400).json({ error: "No settings supplied" });
      return;
    }

    await upsertSettings(req.organizationId!, entries);
    invalidateCache(`settings:${req.organizationId!}`);

    const updated: Record<string, unknown> = {};
    for (const [key, value] of entries) updated[key] = value;
    res.json(updated);
  } catch (error) {
    console.error("PUT /api/settings failed", error);
    res.status(500).json({ error: "Failed to update settings" });
  }
});

// useABCThresholds / useUpdateABCThresholds call this path directly instead of
// going through the generic map, so it is a thin wrapper over one key.
router.get("/abc-thresholds", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    const stored = await readSetting(req.organizationId!, ABC_THRESHOLDS_KEY);
    res.json(stored === undefined ? DEFAULT_ABC_THRESHOLDS : readableThresholds(stored));
  } catch (error) {
    console.error("GET /api/settings/abc-thresholds failed", error);
    res.status(500).json({ error: "Failed to fetch ABC thresholds" });
  }
});

async function saveThresholds(req: AuthRequest, res: Response) {
  try {
    // `organizationId` rides along on the client's payload as a routing hint;
    // the schema drops it, and the org always comes from the session.
    const parsed = abcThresholdsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: firstIssueMessage(parsed.error) });
      return;
    }

    const thresholds = parsed.data;
    await upsertSettings(req.organizationId!, [[ABC_THRESHOLDS_KEY, thresholds]]);
    invalidateCache(`settings:${req.organizationId!}`);
    res.json(thresholds);
  } catch (error) {
    console.error("Write to /api/settings/abc-thresholds failed", error);
    res.status(500).json({ error: "Failed to update ABC thresholds" });
  }
}

router.put("/abc-thresholds", requireAuth, requireOrg, requireOrgAdmin, saveThresholds);
// useUpdateABCThresholds posts rather than puts, so both verbs write the key.
router.post("/abc-thresholds", requireAuth, requireOrg, requireOrgAdmin, saveThresholds);

/**
 * Outbound email settings.
 *
 * These get their own pair of routes rather than going through the generic
 * key/value endpoints because the Resend API key must never travel back to the
 * browser. GET reports only whether a key is stored; PUT merges, so saving the
 * From address alone does not erase the key.
 */
const EMAIL_KEY = "email";

interface StoredEmailConfig {
  resendApiKey?: string;
  from?: string;
}

/**
 * The From address, in the two forms a mail provider accepts: a bare address,
 * or a display name with the address in angle brackets.
 *
 * Nothing validated this field at either end, so `PUT /api/settings/email`
 * stored `this is not an address <<>>` verbatim and outbound mail only failed
 * later, the next time a sign-in link was sent. The same rule is applied in the
 * browser by `isUsableFromAddress` in
 * src/components/settings/EmailSettingsCard.tsx.
 *
 * A host with no dot — `no-reply@localhost` — is refused along with the rest: a
 * provider will not accept it either, and a deployment with no provider key
 * hands its mail to SMTP_URL without consulting this setting at all.
 */
const DISPLAY_NAME_ADDRESS = /^[^<>]*<([^<>]+)>$/;
const FROM_ADDRESS_RULE =
  'From must be an email address, optionally as "Name <address@domain>"';

function isUsableFromAddress(from: string): boolean {
  const bracketed = DISPLAY_NAME_ADDRESS.exec(from.trim());
  const address = (bracketed ? bracketed[1] : from).trim();
  return z.string().email().safeParse(address).success;
}

async function readEmail(organizationId: string): Promise<StoredEmailConfig> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.organizationId, organizationId), eq(settings.key, EMAIL_KEY)))
    .limit(1);
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as StoredEmailConfig) : {};
  } catch {
    return {};
  }
}

router.get("/email", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const current = await readEmail(req.organizationId!);
    res.json({
      hasResendApiKey: Boolean(current.resendApiKey),
      from: current.from ?? "",
    });
  } catch (error) {
    console.error("GET /api/settings/email failed", error);
    res.status(500).json({ error: "Failed to fetch email settings" });
  }
});

router.put("/email", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const current = await readEmail(req.organizationId!);
    const next: StoredEmailConfig = { ...current };

    // An omitted key keeps the stored one; an explicit empty string clears it.
    if (typeof req.body?.resendApiKey === "string") {
      const key = req.body.resendApiKey.trim();
      if (key) next.resendApiKey = key;
      else delete next.resendApiKey;
    }
    if (typeof req.body?.from === "string") {
      const from = req.body.from.trim();
      // An empty From clears it, which is how a deployment goes back to
      // SMTP_URL; anything else has to be an address a provider would take.
      if (from !== "" && !isUsableFromAddress(from)) {
        res.status(400).json({ error: FROM_ADDRESS_RULE });
        return;
      }
      next.from = from;
    }

    await upsertSettings(req.organizationId!, [[EMAIL_KEY, next]]);
    // The cached GET filters protected keys out, but the invalidation keeps
    // the rule "a settings write drops the org's cache entry" without
    // exceptions to remember.
    invalidateCache(`settings:${req.organizationId!}`);

    // Deliberately echoes the same shape as GET: never the key itself.
    res.json({ hasResendApiKey: Boolean(next.resendApiKey), from: next.from ?? "" });
  } catch (error) {
    console.error("PUT /api/settings/email failed", error);
    res.status(500).json({ error: "Failed to update email settings" });
  }
});

export default router;
