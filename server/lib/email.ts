import { eq, and } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "../db/index.js";
import { member, settings, user as userTable } from "../db/schema.js";

/**
 * Outbound email.
 *
 * Two transports, chosen at send time rather than at boot so a deployment can
 * be configured from the admin screen without a restart:
 *
 *  - Resend, when an API key has been saved in the organisation's settings.
 *    This is the deployed path; the key is entered in Settings, never baked
 *    into an image or committed.
 *  - SMTP, from SMTP_URL. In development that points at Mailpit, which accepts
 *    everything and shows it at http://localhost:8025, so magic links and
 *    password resets can be exercised end to end with nothing leaving the
 *    machine.
 *
 * If neither is configured the send throws. It does not silently succeed:
 * a sign-in link that was never sent must not look like one that was.
 */

export const EMAIL_SETTINGS_KEY = "email";

export interface EmailConfig {
  provider?: "resend" | "smtp";
  resendApiKey?: string;
  from?: string;
}

export interface OutboundMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const DEFAULT_FROM = process.env.EMAIL_FROM ?? "iCTRL <no-reply@ictrl.local>";

/**
 * Sign-in and password reset both await their email before answering the
 * browser, so a transport that never replies would hang the request forever
 * rather than failing. Every send is bounded.
 */
const SEND_TIMEOUT_MS = 10_000;

/**
 * Reads the stored config for an organisation. Returns null rather than
 * throwing when there is no organisation (password resets are addressed to a
 * user, who may belong to none yet).
 */
export async function readEmailConfig(organizationId?: string | null): Promise<EmailConfig | null> {
  if (!organizationId) return null;
  try {
    const [row] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(and(eq(settings.organizationId, organizationId), eq(settings.key, EMAIL_SETTINGS_KEY)))
      .limit(1);
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as EmailConfig) : null;
  } catch {
    // A malformed settings row must not take down sign-in; fall through to SMTP.
    return null;
  }
}

async function sendViaResend(apiKey: string, from: string, message: OutboundMessage) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    }),
  });

  if (!res.ok) {
    // Deliberately does not include the response body: a provider error can
    // echo back request details, and this string reaches application logs.
    throw new Error(`Resend rejected the message (HTTP ${res.status})`);
  }
}

async function sendViaSmtp(url: string, from: string, message: OutboundMessage) {
  const transport = nodemailer.createTransport({
    url,
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  });
  await transport.sendMail({
    from,
    to: message.to,
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
  });
}

export async function sendEmail(
  message: OutboundMessage,
  organizationId?: string | null,
): Promise<void> {
  const config = await readEmailConfig(organizationId);
  const from = config?.from?.trim() || DEFAULT_FROM;

  if (config?.resendApiKey?.trim()) {
    await sendViaResend(config.resendApiKey.trim(), from, message);
    return;
  }

  const smtpUrl = process.env.SMTP_URL;
  if (smtpUrl) {
    await sendViaSmtp(smtpUrl, from, message);
    return;
  }

  throw new Error(
    "Email is not configured: add a Resend API key in Settings, or set SMTP_URL.",
  );
}

/**
 * Finds the organisation whose mail configuration should carry a message
 * addressed to this person.
 *
 * Sign-in links and password resets are addressed to an email, not to an
 * organisation, so they used to call sendEmail with no organisation at all —
 * which meant they could never reach a stored Resend key and failed outright
 * on any deployment without SMTP_URL. Invitations kept working, which made the
 * installation look configured while sign-in was broken.
 */
export async function resolveOrganizationForEmail(email: string): Promise<string | null> {
  try {
    const [row] = await db
      .select({ organizationId: member.organizationId })
      .from(member)
      .innerJoin(userTable, eq(member.userId, userTable.id))
      .where(eq(userTable.email, email))
      .limit(1);
    return row?.organizationId ?? null;
  } catch {
    return null;
  }
}

/**
 * Sends to the address, resolving the organisation from the recipient. Used by
 * the auth flows, which know an email but not an organisation.
 */
export async function sendEmailToAddress(message: OutboundMessage): Promise<void> {
  const organizationId = await resolveOrganizationForEmail(message.to);
  await sendEmail(message, organizationId);
}

/** True when a send would reach a transport. Used to hide UI that cannot work. */
export async function isEmailConfigured(organizationId?: string | null): Promise<boolean> {
  if (process.env.SMTP_URL) return true;
  const config = await readEmailConfig(organizationId);
  return Boolean(config?.resendApiKey?.trim());
}
