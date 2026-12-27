import { readSettingObject } from "./org-settings.js";
import { stringList } from "./recipients.js";
import { asText } from "./request-values.js";
import { openSettingSecret } from "./setting-secrets.js";

export const SMS_SETTINGS_KEY = "sms";

export interface SmsConfig {
  enabled: boolean;
  accountSid: string;
  /** Sealed as stored; `openSmsConfig` makes it usable. */
  authToken: string;
  fromNumber: string;
  alertRecipients: string[];
}

function smsConfigFrom(raw: Record<string, unknown>): SmsConfig {
  return {
    enabled: raw.enabled === true,
    accountSid: asText(raw.accountSid),
    authToken: asText(raw.authToken),
    fromNumber: asText(raw.fromNumber),
    alertRecipients: stringList(raw.alertRecipients),
  };
}

export async function readSmsConfig(organizationId: string): Promise<SmsConfig> {
  return smsConfigFrom(await readSettingObject(organizationId, SMS_SETTINGS_KEY));
}

/** The config with its token readable, for the moment of sending only. */
export function openSmsConfig(organizationId: string, c: SmsConfig): SmsConfig {
  return { ...c, authToken: openSettingSecret(organizationId, SMS_SETTINGS_KEY, c.authToken) };
}

export function smsReady(c: SmsConfig): boolean {
  return c.enabled && Boolean(c.accountSid && c.authToken && c.fromNumber) && c.alertRecipients.length > 0;
}

/**
 * One attempt to one number, never retried: Twilio's Messages API has no
 * idempotency key, so a retry after a lost response could send the text twice.
 */
export async function sendSms(c: SmsConfig, to: string, body: string): Promise<void> {
  // Operator-only: tests and outbound proxies.
  const base = process.env.TWILIO_API_BASE_URL?.replace(/\/+$/, "") || "https://api.twilio.com";
  const res = await fetch(`${base}/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/Messages.json`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: c.fromNumber, Body: body }),
  });
  // The response body is not included: it can echo the request, like sendViaResend.
  if (!res.ok) throw new Error(`Twilio rejected the message (HTTP ${res.status})`);
}
