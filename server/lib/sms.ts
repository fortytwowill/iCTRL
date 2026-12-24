import { readSettingObject } from "./org-settings.js";
import { stringList } from "./recipients.js";
import { openSecret, secretScope } from "./secret-box.js";

export const SMS_SETTINGS_KEY = "sms";

export const ACCOUNT_SID_PATTERN = /^AC[0-9a-fA-F]{32}$/;
/** International format: a plus sign, then 7 to 15 digits, the first not 0. */
export const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

export interface SmsConfig {
  enabled: boolean;
  accountSid: string;
  /** Sealed as stored; `openSmsConfig` makes it usable. */
  authToken: string;
  fromNumber: string;
  /** Every number receives every alert text. */
  alertRecipients: string[];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function smsConfigFrom(raw: Record<string, unknown>): SmsConfig {
  return {
    enabled: raw.enabled === true,
    accountSid: text(raw.accountSid),
    authToken: text(raw.authToken),
    fromNumber: text(raw.fromNumber),
    alertRecipients: stringList(raw.alertRecipients),
  };
}

export async function readSmsConfig(organizationId: string): Promise<SmsConfig> {
  return smsConfigFrom(await readSettingObject(organizationId, SMS_SETTINGS_KEY));
}

/** The config with its token readable, for the moment of sending only. */
export function openSmsConfig(organizationId: string, c: SmsConfig): SmsConfig {
  return { ...c, authToken: openSecret(c.authToken, secretScope(organizationId, SMS_SETTINGS_KEY)) };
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
