import type { Response } from "express";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { ABC_THRESHOLDS_KEY, abcThresholdsSchema, readAbcThresholds } from "../lib/abc-thresholds.js";
import {
  AI_SETTINGS_KEY,
  aiConfigFrom,
  aiConfigReady,
  aiEndpointProblem,
  readAiConfig,
  type AiConfig,
} from "../lib/ai-provider.js";
import { EMAIL_SETTINGS_KEY, readEmailConfig, type EmailConfig } from "../lib/email.js";
import {
  SENTRY_SETTINGS_KEY,
  refreshSentryDsn,
  rememberSentryDsn,
  sentryDsnFrom,
  sentryHostProblem,
} from "../lib/error-reporting.js";
import { RequestError } from "../lib/errors.js";
import { requireOrgAdmin, requireOrgMasterAdmin } from "../lib/org-role-guards.js";
import { orgRouter } from "../lib/org-router.js";
import { asRecord, readSettingObject, writeSetting } from "../lib/org-settings.js";
import { parseRecipients } from "../lib/recipients.js";
import { parseBody } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";
import { sealSettingSecret, type SettingKey } from "../lib/setting-secrets.js";
import { SMS_SETTINGS_KEY, readSmsConfig, smsReady, type SmsConfig } from "../lib/sms.js";
import { alertChannelsReady, readAlertRules } from "../lib/stock-alerts.js";
import { ALERT_SETTINGS_KEY } from "../lib/stock-rules.js";
import { sameEndpointOrigin } from "../../shared/ai-endpoint.js";
import { ALERT_KINDS, type AlertKind } from "../../shared/alerts.js";
import {
  PHONE_PATTERN,
  TWILIO_ACCOUNT_SID_PATTERN,
  isEmailAddress,
  isUsableFromAddress,
} from "../../shared/contact.js";
import { SENTRY_DSN_RULE, isUsableSentryDsn } from "../../shared/error-reporting-rules.js";
import { TEXT_LIMITS } from "../../shared/limits.js";

const router = orgRouter();

/** The settings GET and PUT / serve, to every member. Any other row stays out of the answer. */
const generalSettings = z.object({
  projectLabel: z.string().max(TEXT_LIMITS.name, `must be at most ${TEXT_LIMITS.name} characters`).optional(),
  [ABC_THRESHOLDS_KEY]: abcThresholdsSchema.optional(),
});
const GENERAL_KEYS = Object.keys(generalSettings.shape) as (keyof typeof generalSettings.shape)[];

/** Settings with a route of their own, because they hold a secret or need a stronger role. */
const DEDICATED_KEYS: readonly string[] = [
  EMAIL_SETTINGS_KEY,
  SMS_SETTINGS_KEY,
  ALERT_SETTINGS_KEY,
  AI_SETTINGS_KEY,
  SENTRY_SETTINGS_KEY,
] satisfies SettingKey[];

/** Derived, never stored: whether the assistant is on and configured. */
const AI_ASSISTANT_ENABLED_FLAG = "ai_assistant_enabled";

/** A row written by hand can hold a bare string that is not JSON; it must not fail the others. */
function parseSettingValue(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(
        and(eq(settings.organizationId, req.organizationId!), inArray(settings.key, [...GENERAL_KEYS, AI_SETTINGS_KEY])),
      );
    const stored = new Map(rows.map((row) => [row.key, parseSettingValue(row.value)]));

    res.json({
      ...Object.fromEntries(GENERAL_KEYS.filter((key) => stored.has(key)).map((key) => [key, stored.get(key)])),
      [AI_ASSISTANT_ENABLED_FLAG]: aiConfigReady(aiConfigFrom(asRecord(stored.get(AI_SETTINGS_KEY)))),
    });
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings", "Failed to fetch settings");
  }
});

router.put("/", requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { body } = req;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new RequestError("Body must be an object of key/value pairs");
    }

    const keys = Object.keys(body);
    const dedicated = keys.find((key) => DEDICATED_KEYS.includes(key.toLowerCase()));
    if (dedicated) {
      res.status(403).json({ error: `The "${dedicated}" setting is managed by its own endpoint` });
      return;
    }
    if (keys.some((key) => key.toLowerCase() === AI_ASSISTANT_ENABLED_FLAG)) {
      res
        .status(403)
        .json({ error: `"${AI_ASSISTANT_ENABLED_FLAG}" is derived from the AI assistant configuration` });
      return;
    }
    const unknown = keys.find((key) => !(GENERAL_KEYS as string[]).includes(key));
    if (unknown !== undefined) throw new RequestError(`"${unknown}" is not a valid setting key`);
    if (keys.length === 0) throw new RequestError("No settings supplied");

    const changes = parseBody(generalSettings, body);
    for (const key of GENERAL_KEYS) {
      if (changes[key] !== undefined) await writeSetting(req.organizationId!, key, changes[key]);
    }
    res.json(changes);
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings", "Failed to update settings");
  }
});

router.get("/abc-thresholds", async (req: AuthRequest, res: Response) => {
  try {
    res.json(await readAbcThresholds(req.organizationId!));
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/abc-thresholds", "Failed to fetch ABC thresholds");
  }
});

router.post("/abc-thresholds", requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const thresholds = parseBody(abcThresholdsSchema, req.body);
    await writeSetting(req.organizationId!, ABC_THRESHOLDS_KEY, thresholds);
    res.json(thresholds);
  } catch (error) {
    sendRouteError(res, error, "POST /api/settings/abc-thresholds", "Failed to update ABC thresholds");
  }
});

/*
 * The routes below merge: a field that is absent keeps its stored value. A stored secret
 * never travels back to the browser; the answer says only whether there is one.
 */

function trimmedField(body: Record<string, unknown>, field: string): string | undefined {
  const value = body[field];
  return typeof value === "string" ? value.trim() : undefined;
}

function enabledFrom(body: Record<string, unknown>): boolean | undefined {
  const { enabled } = body;
  if (enabled !== undefined && typeof enabled !== "boolean") {
    throw new RequestError("enabled must be true or false");
  }
  return enabled;
}

function requireRecipients(...args: Parameters<typeof parseRecipients>): string[] {
  const parsed = parseRecipients(...args);
  if (!parsed.ok) throw new RequestError(parsed.error);
  return parsed.list;
}

function emailView(c: EmailConfig) {
  return {
    hasResendApiKey: Boolean(c.resendApiKey),
    from: c.from ?? "",
    enabled: c.enabled === true,
    alertRecipients: c.alertRecipients ?? [],
  };
}

router.get("/email", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    res.json(emailView(await readEmailConfig(req.organizationId!)));
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/email", "Failed to fetch email settings");
  }
});

router.put("/email", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const body = asRecord(req.body);
    const next = await readEmailConfig(org);

    const apiKey = trimmedField(body, "resendApiKey");
    if (apiKey) next.resendApiKey = sealSettingSecret(org, EMAIL_SETTINGS_KEY, apiKey);
    else if (apiKey === "") delete next.resendApiKey;

    const from = trimmedField(body, "from");
    if (from !== undefined) {
      // Empty clears it, which is how an organisation goes back to the deployment's own mail.
      if (from !== "" && !isUsableFromAddress(from)) {
        throw new RequestError('From must be an email address, optionally as "Name <address@domain>"');
      }
      next.from = from;
    }
    next.enabled = enabledFrom(body) ?? next.enabled;
    if (body.alertRecipients !== undefined) {
      next.alertRecipients = requireRecipients(
        body.alertRecipients,
        isEmailAddress,
        (entry) => `"${entry}" is not a valid email address`,
      );
    }
    if (next.enabled && !next.alertRecipients?.length) {
      throw new RequestError("Add at least one alert recipient before turning email alerts on");
    }

    await writeSetting(org, EMAIL_SETTINGS_KEY, next);
    res.json(emailView(next));
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings/email", "Failed to update email settings");
  }
});

const PHONE_RULE = "Phone numbers must be in international format, e.g. +15551234567";

function smsView({ authToken, ...c }: SmsConfig) {
  return { ...c, hasAuthToken: Boolean(authToken) };
}

router.get("/sms", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    res.json(smsView(await readSmsConfig(req.organizationId!)));
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/sms", "Failed to fetch SMS settings");
  }
});

router.put("/sms", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const body = asRecord(req.body);
    const next = await readSmsConfig(org);

    next.enabled = enabledFrom(body) ?? next.enabled;
    const accountSid = trimmedField(body, "accountSid");
    if (accountSid !== undefined) {
      if (accountSid !== "" && !TWILIO_ACCOUNT_SID_PATTERN.test(accountSid)) {
        throw new RequestError("Account SID is AC followed by 32 hexadecimal characters");
      }
      next.accountSid = accountSid;
    }
    const authToken = trimmedField(body, "authToken");
    if (authToken !== undefined) {
      if (authToken.length > 200) throw new RequestError("Auth Token is too long");
      next.authToken = sealSettingSecret(org, SMS_SETTINGS_KEY, authToken);
    }
    if (body.alertRecipients !== undefined) {
      next.alertRecipients = requireRecipients(
        body.alertRecipients,
        (entry) => PHONE_PATTERN.test(entry),
        () => PHONE_RULE,
      );
    }
    const fromNumber = trimmedField(body, "fromNumber");
    if (fromNumber !== undefined) {
      if (fromNumber !== "" && !PHONE_PATTERN.test(fromNumber)) throw new RequestError(PHONE_RULE);
      next.fromNumber = fromNumber;
    }
    if (next.enabled && !smsReady(next)) {
      throw new RequestError(
        "Fill in the Account SID, Auth Token, From number and at least one alert recipient number before turning SMS on",
      );
    }

    await writeSetting(org, SMS_SETTINGS_KEY, next);
    res.json(smsView(next));
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings/sms", "Failed to update SMS settings");
  }
});

function isAlertKind(key: string): key is AlertKind {
  return (ALERT_KINDS as readonly string[]).includes(key);
}

// `emailReady` and `smsReady` let the page disable the switches of a channel that has nowhere to send.
router.get("/alerts", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const [rules, ready] = await Promise.all([readAlertRules(org), alertChannelsReady(org)]);
    res.json({ rules, ...ready });
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/alerts", "Failed to fetch alert settings");
  }
});

router.put("/alerts", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const incoming = asRecord(req.body).rules;
    if (incoming === null || typeof incoming !== "object" || Array.isArray(incoming)) {
      throw new RequestError("rules must be an object");
    }

    const rules = await readAlertRules(org);
    for (const [key, value] of Object.entries(incoming)) {
      if (!isAlertKind(key)) throw new RequestError(`Unknown alert type: ${key}`);
      const { email, sms } = asRecord(value);
      if (typeof email !== "boolean" || typeof sms !== "boolean") {
        throw new RequestError(`Alert "${key}" needs true or false for email and sms`);
      }
      rules[key] = { email, sms };
    }

    await writeSetting(org, ALERT_SETTINGS_KEY, rules);
    res.json({ rules, ...(await alertChannelsReady(org)) });
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings/alerts", "Failed to update alert settings");
  }
});

function aiView({ apiKey, ...c }: AiConfig) {
  return { ...c, hasApiKey: Boolean(apiKey) };
}

router.get("/ai-assistant", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    res.json(aiView(await readAiConfig(req.organizationId!)));
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/ai-assistant", "Failed to fetch AI assistant settings");
  }
});

router.put("/ai-assistant", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const body = asRecord(req.body);
    const current = await readAiConfig(org);
    const next = { ...current };

    next.enabled = enabledFrom(body) ?? next.enabled;
    const endpoint = trimmedField(body, "endpoint");
    if (endpoint !== undefined) {
      const problem = endpoint === "" ? null : aiEndpointProblem(endpoint);
      if (problem) throw new RequestError(problem);
      next.endpoint = endpoint.replace(/\/+$/, "");
    }
    const model = trimmedField(body, "model");
    if (model !== undefined) {
      if (model.length > 200) throw new RequestError("Model name is too long");
      next.model = model;
    }
    const apiKey = trimmedField(body, "apiKey");
    if (apiKey !== undefined) {
      if (apiKey.length > 500) throw new RequestError("API key is too long");
      next.apiKey = sealSettingSecret(org, AI_SETTINGS_KEY, apiKey);
    } else if (endpoint === "") {
      // The key belongs to the provider it was entered for.
      next.apiKey = "";
    } else if (endpoint !== undefined && next.apiKey && !sameEndpointOrigin(current.endpoint, next.endpoint)) {
      throw new RequestError("Enter the API key again to use it with a different endpoint");
    }
    if (next.enabled && !aiConfigReady(next)) {
      throw new RequestError("Fill in the endpoint, model and API key before turning the AI assistant on");
    }

    await writeSetting(org, AI_SETTINGS_KEY, next);
    res.json(aiView(next));
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings/ai-assistant", "Failed to update AI assistant settings");
  }
});

// A Sentry DSN is public by design (it ships in browser code), so every member may read it:
// their browser reports its own errors with it.
router.get("/sentry", async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    // Keeps the server-side reporter's copy current.
    const dsn = await refreshSentryDsn(org, async () =>
      sentryDsnFrom(await readSettingObject(org, SENTRY_SETTINGS_KEY)),
    );
    res.json({ dsn });
  } catch (error) {
    sendRouteError(res, error, "GET /api/settings/sentry", "Failed to fetch error reporting settings");
  }
});

router.put("/sentry", requireOrgMasterAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const org = req.organizationId!;
    const dsn = trimmedField(asRecord(req.body), "dsn");
    if (dsn === undefined) {
      throw new RequestError("dsn must be a string; send an empty one to turn error reporting off");
    }
    if (dsn !== "") {
      const problem = isUsableSentryDsn(dsn) ? sentryHostProblem(dsn) : SENTRY_DSN_RULE;
      if (problem) throw new RequestError(problem);
    }

    await writeSetting(org, SENTRY_SETTINGS_KEY, { dsn });
    rememberSentryDsn(org, dsn);
    res.json({ dsn });
  } catch (error) {
    sendRouteError(res, error, "PUT /api/settings/sentry", "Failed to update error reporting settings");
  }
});

export default router;
