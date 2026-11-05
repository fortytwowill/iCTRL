import { Router, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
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

function coerceThresholds(input: unknown): { A: number; B: number; C: number } {
  const source = (input ?? {}) as Record<string, unknown>;
  const pick = (key: "A" | "B" | "C") => {
    const raw = source[key];
    const parsed = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(parsed) ? parsed : DEFAULT_ABC_THRESHOLDS[key];
  };
  return { A: pick("A"), B: pick("B"), C: pick("C") };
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
    const rows = await db
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(eq(settings.organizationId, req.organizationId!));

    const flat: Record<string, unknown> = {};
    for (const row of rows) {
      if (PROTECTED_KEYS.has(row.key)) continue;
      flat[row.key] = parseSettingValue(row.value);
    }

    // Both AI keys are answered here rather than left undefined, so the client
    // never has to guess what an absent key means. Absent organisation choice
    // is off, which is what the Privacy page promises.
    flat[AI_ASSISTANT_KEY] = flat[AI_ASSISTANT_KEY] === true;
    // Written last, so a stored row of the same name cannot shadow the
    // deployment's answer.
    flat[AI_ASSISTANT_AVAILABLE_KEY] = aiAssistantAllowedByDeployment();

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
    res.json(stored === undefined ? DEFAULT_ABC_THRESHOLDS : coerceThresholds(stored));
  } catch (error) {
    console.error("GET /api/settings/abc-thresholds failed", error);
    res.status(500).json({ error: "Failed to fetch ABC thresholds" });
  }
});

async function saveThresholds(req: AuthRequest, res: Response) {
  try {
    const thresholds = coerceThresholds(req.body);
    await upsertSettings(req.organizationId!, [[ABC_THRESHOLDS_KEY, thresholds]]);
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
    if (typeof req.body?.from === "string") next.from = req.body.from.trim();

    await upsertSettings(req.organizationId!, [[EMAIL_KEY, next]]);

    // Deliberately echoes the same shape as GET: never the key itself.
    res.json({ hasResendApiKey: Boolean(next.resendApiKey), from: next.from ?? "" });
  } catch (error) {
    console.error("PUT /api/settings/email failed", error);
    res.status(500).json({ error: "Failed to update email settings" });
  }
});

export default router;
