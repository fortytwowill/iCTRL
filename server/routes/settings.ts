import { Router, type Response } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { cached, invalidateCache } from "../lib/cache.js";
import { requireOrgAdmin, requireOrgMasterAdmin } from "../lib/org-role-guards.js";
import { ABC_THRESHOLDS_KEY, abcThresholdsSchema, readAbcThresholds } from "../lib/abc-thresholds.js";
import { alertEmailRecipients } from "../lib/alert-recipients.js";
import { isEmailConfigured } from "../lib/email.js";
import { asRecord, readSettingObject } from "../lib/org-settings.js";
import { parseRecipients, stringList } from "../lib/recipients.js";
import {
  ACCOUNT_SID_PATTERN,
  PHONE_PATTERN,
  SMS_SETTINGS_KEY,
  readSmsConfig,
  smsReady,
  type SmsConfig,
} from "../lib/sms.js";
import {
  AI_SETTINGS_KEY,
  aiConfigFrom,
  aiConfigReady,
  aiEndpointProblem,
  readAiConfig,
  sameEndpointOrigin,
  type AiConfig,
} from "../lib/ai-provider.js";
import { ALERT_KINDS, ALERT_SETTINGS_KEY, alertRulesFrom, type AlertKind } from "../lib/stock-rules.js";
import { sendRouteError } from "../lib/route-errors.js";
import { sealSecret, secretScope } from "../lib/secret-box.js";
import { SENTRY_SETTINGS_KEY, rememberSentryDsn, sentryDsnFrom, sentryHostProblem } from "../lib/error-reporting.js";
import { SENTRY_DSN_RULE, isUsableSentryDsn } from "../lib/error-reporting-rules.js";

const router = Router();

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
async function upsertSettings(organizationId: string, entries: [string, unknown][]): Promise<void> {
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

/** `A: must not exceed 100%` — the class first, so the client can say which. */
function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid ABC thresholds";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

/**
 * Keys that this generic endpoint must never read or write.
 *
 * The settings table is a single key/value store, so a route that returns
 * "every row for the organisation" will happily hand out the outbound mail
 * credentials too — and `useSettings()` calls this on ordinary pages just to
 * read the Projects label, which put the Resend API key in every member's
 * browser. These keys are served only by their own hardened routes. Compare
 * case-insensitively: a stored `Email` row is the same credential as `email`,
 * and a case variant in a PUT must not slip past the guard either.
 */
const PROTECTED_KEYS = new Set([
  "email",
  SMS_SETTINGS_KEY,
  ALERT_SETTINGS_KEY,
  AI_SETTINGS_KEY,
  SENTRY_SETTINGS_KEY,
]);

/** What the generic PUT may store: the settings without a route of their own. */
const GENERIC_KEYS = new Set(["projectLabel", ABC_THRESHOLDS_KEY]);

/**
 * Derived, never stored: true when the organisation's assistant is on and fully
 * configured. Served to every member by GET /api/settings so the assistant
 * panels know whether to render.
 */
export const AI_ASSISTANT_ENABLED_FLAG = "ai_assistant_enabled";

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
      let aiRaw: unknown;
      for (const row of rows) {
        if (row.key === AI_SETTINGS_KEY) aiRaw = parseSettingValue(row.value);
        // Assigning `__proto__` to a plain object changes its prototype rather
        // than storing a value, so an old row with this key must stay hidden.
        if (row.key === "__proto__" || PROTECTED_KEYS.has(row.key.toLowerCase())) continue;
        loaded[row.key] = parseSettingValue(row.value);
      }

      // Written last, so a legacy stored `ai_assistant_enabled` row is inert.
      loaded[AI_ASSISTANT_ENABLED_FLAG] = aiConfigReady(aiConfigFrom(asRecord(aiRaw)));
      return loaded;
    });

    res.json(flat);
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings", "Failed to fetch settings");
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

    if (entries.some(([key]) => key === "__proto__")) {
      res.status(400).json({ error: `"__proto__" is not a valid setting key` });
      return;
    }

    // Writing `email` here would replace the stored config wholesale, which is
    // how a member could point the organisation's outbound mail at their own
    // Resend account and read every invitation link it sends.
    const protectedWrite = entries.find(([key]) => PROTECTED_KEYS.has(key.toLowerCase()));
    if (protectedWrite) {
      res.status(403).json({
        error: `The "${protectedWrite[0]}" setting is managed by its own endpoint`,
      });
      return;
    }

    if (entries.some(([key]) => key.toLowerCase() === AI_ASSISTANT_ENABLED_FLAG)) {
      res.status(403).json({
        error: `"${AI_ASSISTANT_ENABLED_FLAG}" is derived from the AI assistant configuration`,
      });
      return;
    }

    // The dedicated thresholds endpoint validates; the generic map used to
    // store any JSON under the same key, so a client could put an inverted or
    // out-of-range policy past every check and read it back via GET.
    const thresholdIndex = entries.findIndex(([key]) => key === ABC_THRESHOLDS_KEY);
    if (thresholdIndex !== -1) {
      const parsed = abcThresholdsSchema.safeParse(entries[thresholdIndex][1]);
      if (!parsed.success) {
        res.status(400).json({ error: firstIssueMessage(parsed.error) });
        return;
      }
      entries[thresholdIndex] = [ABC_THRESHOLDS_KEY, parsed.data];
    }

    // Only the keys the app writes here, so a caller cannot fill the table with its own.
    const unknown = entries.find(([key]) => !GENERIC_KEYS.has(key));
    if (unknown) {
      res.status(400).json({ error: `"${unknown[0]}" is not a valid setting key` });
      return;
    }

    if (entries.length === 0) {
      res.status(400).json({ error: "No settings supplied" });
      return;
    }

    await upsertSettings(req.organizationId!, entries);
    invalidateCache(`settings:${req.organizationId!}`);

    res.json(Object.fromEntries(entries));
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings", "Failed to update settings");
  }
});

// useABCThresholds / useUpdateABCThresholds call this path directly instead of
// going through the generic map, so it is a thin wrapper over one key.
router.get("/abc-thresholds", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    res.json(await readAbcThresholds(req.organizationId!));
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/abc-thresholds", "Failed to fetch ABC thresholds");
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
    sendRouteError(res, error, "Write to /api/settings/abc-thresholds", "Failed to update ABC thresholds");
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
  /** Switches stock alert emails only; account mail is unaffected. */
  enabled?: boolean;
  /** Where stock alert emails go, one message per address. */
  alertRecipients?: string[];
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
const FROM_ADDRESS_RULE = 'From must be an email address, optionally as "Name <address@domain>"';

function isUsableFromAddress(from: string): boolean {
  // It ends up in a mail header: no line breaks or other control characters.
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(from.trim())) return false;
  const bracketed = DISPLAY_NAME_ADDRESS.exec(from.trim());
  const address = (bracketed ? bracketed[1] : from).trim();
  return z.string().email().safeParse(address).success;
}

async function readEmail(organizationId: string): Promise<StoredEmailConfig> {
  const raw = await readSettingObject(organizationId, EMAIL_KEY);
  const config: StoredEmailConfig = {};
  if (typeof raw.resendApiKey === "string") config.resendApiKey = raw.resendApiKey;
  if (typeof raw.from === "string") config.from = raw.from;
  if (raw.enabled === true) config.enabled = true;
  if (Array.isArray(raw.alertRecipients)) config.alertRecipients = stringList(raw.alertRecipients);
  return config;
}

function emailView(c: StoredEmailConfig) {
  return {
    hasResendApiKey: Boolean(c.resendApiKey),
    from: c.from ?? "",
    enabled: c.enabled === true,
    alertRecipients: c.alertRecipients ?? [],
  };
}

router.get(
  "/email",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      res.json(emailView(await readEmail(req.organizationId!)));
    } catch (error) {
      sendRouteError(res, error, "GET /api/settings/email", "Failed to fetch email settings");
    }
  },
);

router.put(
  "/email",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const current = await readEmail(req.organizationId!);
      const next: StoredEmailConfig = { ...current };

      // An omitted key keeps the stored one; an explicit empty string clears it.
      if (typeof req.body?.resendApiKey === "string") {
        const key = req.body.resendApiKey.trim();
        if (key) next.resendApiKey = sealSecret(key, secretScope(req.organizationId!, EMAIL_KEY));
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
      // Only stock alert emails are switched by `enabled`. Invitations, sign-in
      // links and password resets must keep working whatever it says.
      if (req.body?.enabled !== undefined) {
        if (typeof req.body.enabled !== "boolean") {
          res.status(400).json({ error: "enabled must be true or false" });
          return;
        }
        next.enabled = req.body.enabled;
      }
      if (req.body?.alertRecipients !== undefined) {
        const parsed = parseRecipients(
          req.body.alertRecipients,
          (entry) => z.string().email().safeParse(entry).success,
          (entry) => `"${entry}" is not a valid email address`,
        );
        if (!parsed.ok) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        next.alertRecipients = parsed.list;
      }
      if (next.enabled && (next.alertRecipients?.length ?? 0) === 0) {
        res.status(400).json({ error: "Add at least one alert recipient before turning email alerts on" });
        return;
      }

      await upsertSettings(req.organizationId!, [[EMAIL_KEY, next]]);
      // The cached GET filters protected keys out, but the invalidation keeps
      // the rule "a settings write drops the org's cache entry" without
      // exceptions to remember.
      invalidateCache(`settings:${req.organizationId!}`);

      // Deliberately echoes the same shape as GET: never the key itself.
      res.json(emailView(next));
    } catch (error) {
      sendRouteError(res, error, "PUT /api/settings/email", "Failed to update email settings");
    }
  },
);

/** `body[field]` trimmed when it is a string; undefined when absent or not a string. */
function trimmedField(body: Record<string, unknown>, field: string): string | undefined {
  const value = body[field];
  return typeof value === "string" ? value.trim() : undefined;
}

function smsView(c: SmsConfig) {
  return {
    enabled: c.enabled,
    accountSid: c.accountSid,
    fromNumber: c.fromNumber,
    alertRecipients: c.alertRecipients,
    hasAuthToken: Boolean(c.authToken),
  };
}

/**
 * Outbound SMS (Twilio). Like the email routes, these never send the secret
 * back: GET reports only whether an Auth Token is stored, and an omitted
 * `authToken` on PUT keeps it.
 */
router.get(
  "/sms",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      res.json(smsView(await readSmsConfig(req.organizationId!)));
    } catch (error) {
      sendRouteError(res, error, "GET /api/settings/sms", "Failed to fetch SMS settings");
    }
  },
);

router.put(
  "/sms",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.organizationId!;
      const body = asRecord(req.body);
      const next = await readSmsConfig(org);

      if (body.enabled !== undefined) {
        if (typeof body.enabled !== "boolean") {
          res.status(400).json({ error: "enabled must be true or false" });
          return;
        }
        next.enabled = body.enabled;
      }
      const accountSid = trimmedField(body, "accountSid");
      if (accountSid !== undefined) {
        if (accountSid !== "" && !ACCOUNT_SID_PATTERN.test(accountSid)) {
          res.status(400).json({ error: "Account SID is AC followed by 32 hexadecimal characters" });
          return;
        }
        next.accountSid = accountSid;
      }
      const authToken = trimmedField(body, "authToken");
      if (authToken !== undefined) {
        if (authToken.length > 200) {
          res.status(400).json({ error: "Auth Token is too long" });
          return;
        }
        next.authToken = sealSecret(authToken, secretScope(org, SMS_SETTINGS_KEY));
      }
      const recipients = body.alertRecipients;
      if (recipients !== undefined) {
        const parsed = parseRecipients(
          recipients,
          (entry) => PHONE_PATTERN.test(entry),
          () => "Phone numbers must be in international format, e.g. +15551234567",
        );
        if (!parsed.ok) {
          res.status(400).json({ error: parsed.error });
          return;
        }
        next.alertRecipients = parsed.list;
      }
      const fromNumber = trimmedField(body, "fromNumber");
      if (fromNumber !== undefined) {
        if (fromNumber !== "" && !PHONE_PATTERN.test(fromNumber)) {
          res.status(400).json({ error: "Phone numbers must be in international format, e.g. +15551234567" });
          return;
        }
        next.fromNumber = fromNumber;
      }
      if (
        next.enabled &&
        !(next.accountSid && next.authToken && next.fromNumber && next.alertRecipients.length > 0)
      ) {
        res.status(400).json({
          error:
            "Fill in the Account SID, Auth Token, From number and at least one alert recipient number before turning SMS on",
        });
        return;
      }

      await upsertSettings(org, [[SMS_SETTINGS_KEY, next]]);
      invalidateCache(`settings:${org}`);
      res.json(smsView(next));
    } catch (error) {
      sendRouteError(res, error, "PUT /api/settings/sms", "Failed to update SMS settings");
    }
  },
);

function isAlertKind(key: string): key is AlertKind {
  // ALERT_KINDS is a readonly tuple of strings; widened only to ask `includes` about an arbitrary string.
  return (ALERT_KINDS as readonly string[]).includes(key);
}

/**
 * Whether each channel has anywhere to send: switched on, at least one
 * recipient, and (email) a transport. The alert grid disables a channel's
 * checkboxes when this is false, and the dispatcher applies the same rules.
 */
async function channelReadiness(org: string) {
  const [email, sms] = await Promise.all([readEmail(org), readSmsConfig(org)]);
  const emailWanted = (await alertEmailRecipients(org, email)).length > 0;
  return {
    emailReady: emailWanted && (await isEmailConfigured(org)),
    smsReady: smsReady(sms),
  };
}

/**
 * Which stock events send an alert, by channel. `emailReady` / `smsReady` tell
 * the page whether a channel has anywhere to send, so it can disable the
 * switches rather than let an admin tick a box that does nothing.
 */
router.get(
  "/alerts",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.organizationId!;
      const stored = await readSettingObject(org, ALERT_SETTINGS_KEY);
      res.json({ rules: alertRulesFrom(stored), ...(await channelReadiness(org)) });
    } catch (error) {
      sendRouteError(res, error, "GET /api/settings/alerts", "Failed to fetch alert settings");
    }
  },
);

router.put(
  "/alerts",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.organizationId!;
      const incoming = asRecord(req.body).rules;
      if (incoming === null || typeof incoming !== "object" || Array.isArray(incoming)) {
        res.status(400).json({ error: "rules must be an object" });
        return;
      }

      const rules = alertRulesFrom(await readSettingObject(org, ALERT_SETTINGS_KEY));
      for (const [key, value] of Object.entries(incoming)) {
        if (!isAlertKind(key)) {
          res.status(400).json({ error: `Unknown alert type: ${key}` });
          return;
        }
        const channels = asRecord(value);
        if (typeof channels.email !== "boolean" || typeof channels.sms !== "boolean") {
          res.status(400).json({ error: `Alert "${key}" needs true or false for email and sms` });
          return;
        }
        rules[key] = { email: channels.email, sms: channels.sms };
      }

      await upsertSettings(org, [[ALERT_SETTINGS_KEY, rules]]);
      invalidateCache(`settings:${org}`);

      res.json({ rules, ...(await channelReadiness(org)) });
    } catch (error) {
      sendRouteError(res, error, "PUT /api/settings/alerts", "Failed to update alert settings");
    }
  },
);

function aiView(c: AiConfig) {
  return { enabled: c.enabled, endpoint: c.endpoint, model: c.model, hasApiKey: Boolean(c.apiKey) };
}

/** The AI assistant's provider settings. The API key never travels back; an omitted `apiKey` keeps it. */
router.get(
  "/ai-assistant",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      res.json(aiView(await readAiConfig(req.organizationId!)));
    } catch (error) {
      sendRouteError(res, error, "GET /api/settings/ai-assistant", "Failed to fetch AI assistant settings");
    }
  },
);

router.put(
  "/ai-assistant",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.organizationId!;
      const body = asRecord(req.body);
      const current = await readAiConfig(org);
      const next = { ...current };

      if (body.enabled !== undefined) {
        if (typeof body.enabled !== "boolean") {
          res.status(400).json({ error: "enabled must be true or false" });
          return;
        }
        next.enabled = body.enabled;
      }
      const endpoint = trimmedField(body, "endpoint");
      if (endpoint !== undefined) {
        const problem = endpoint === "" ? null : aiEndpointProblem(endpoint);
        if (problem) {
          res.status(400).json({ error: problem });
          return;
        }
        next.endpoint = endpoint.replace(/\/+$/, "");
      }
      const model = trimmedField(body, "model");
      if (model !== undefined) {
        if (model.length > 200) {
          res.status(400).json({ error: "Model name is too long" });
          return;
        }
        next.model = model;
      }
      const apiKey = trimmedField(body, "apiKey");
      if (apiKey !== undefined) {
        if (apiKey.length > 500) {
          res.status(400).json({ error: "API key is too long" });
          return;
        }
        next.apiKey = sealSecret(apiKey, secretScope(org, AI_SETTINGS_KEY));
      } else if (endpoint === "") {
        // The key belongs to the provider it was entered for.
        next.apiKey = "";
      } else if (endpoint !== undefined && next.apiKey && !sameEndpointOrigin(current.endpoint, next.endpoint)) {
        res.status(400).json({ error: "Enter the API key again to use it with a different endpoint" });
        return;
      }
      if (next.enabled && !(next.endpoint && next.model && next.apiKey)) {
        res.status(400).json({
          error: "Fill in the endpoint, model and API key before turning the AI assistant on",
        });
        return;
      }

      await upsertSettings(org, [[AI_SETTINGS_KEY, next]]);
      invalidateCache(`settings:${org}`);
      res.json(aiView(next));
    } catch (error) {
      sendRouteError(res, error, "PUT /api/settings/ai-assistant", "Failed to update AI assistant settings");
    }
  },
);

/**
 * Error reporting (Sentry). A DSN is public by design (it ships in browser code), so
 * every member may read it: their browser reports its own errors with it. Only the
 * master admin may change it. An empty `dsn` turns reporting off.
 */
router.get("/sentry", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const dsn = sentryDsnFrom(await readSettingObject(org, SENTRY_SETTINGS_KEY));
    // Keeps the server-side reporter's copy current; see rememberSentryDsn.
    rememberSentryDsn(org, dsn);
    res.json({ dsn });
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/sentry", "Failed to fetch error reporting settings");
  }
});

router.put(
  "/sentry",
  requireAuth,
  requireOrg,
  requireOrgMasterAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const org = req.organizationId!;
      const dsn = trimmedField(asRecord(req.body), "dsn");
      if (dsn === undefined) {
        res
          .status(400)
          .json({ error: "dsn must be a string; send an empty one to turn error reporting off" });
        return;
      }
      if (dsn !== "" && !isUsableSentryDsn(dsn)) {
        res.status(400).json({ error: SENTRY_DSN_RULE });
        return;
      }
      const hostProblem = dsn === "" ? null : sentryHostProblem(dsn);
      if (hostProblem) {
        res.status(400).json({ error: hostProblem });
        return;
      }

      await upsertSettings(org, [[SENTRY_SETTINGS_KEY, { dsn }]]);
      invalidateCache(`settings:${org}`);
      rememberSentryDsn(org, dsn);
      res.json({ dsn });
    } catch (error) {
      sendRouteError(res, error, "PUT /api/settings/sentry", "Failed to update error reporting settings");
    }
  },
);

export default router;
