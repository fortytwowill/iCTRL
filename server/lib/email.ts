import { and, asc, eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import { isStoredCreatorRole } from "./org-roles.js";
import { readSettingObject } from "./org-settings.js";
import { takeDeploymentMailSlot, type MailOwner } from "./rate-limit.js";
import { stringList } from "./recipients.js";
import { openSettingSecret } from "./setting-secrets.js";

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
  /** Sealed (secret-box.ts), or readable text in a row from before keys were sealed. */
  resendApiKey?: string;
  from?: string;
  /** Switches stock alert emails only; account mail is unaffected. */
  enabled?: boolean;
  alertRecipients?: string[];
}

export interface OutboundMessage {
  to: string;
  subject: string;
  text: string;
}

const DEFAULT_FROM = process.env.EMAIL_FROM ?? "iCTRL <no-reply@ictrl.local>";

/**
 * Sign-in and password reset both await their email before answering the
 * browser, so a transport that never replies would hang the request forever
 * rather than failing. Every send is bounded.
 */
const SEND_TIMEOUT_MS = 10_000;

function emailConfigFrom(raw: Record<string, unknown>): EmailConfig {
  const config: EmailConfig = {};
  if (typeof raw.resendApiKey === "string") config.resendApiKey = raw.resendApiKey;
  if (typeof raw.from === "string") config.from = raw.from;
  if (raw.enabled === true) config.enabled = true;
  if (Array.isArray(raw.alertRecipients)) config.alertRecipients = stringList(raw.alertRecipients);
  return config;
}

/** A failed read throws: an organisation with its own key must not be sent for as if it had none. */
export async function readEmailConfig(organizationId: string): Promise<EmailConfig> {
  return emailConfigFrom(await readSettingObject(organizationId, EMAIL_SETTINGS_KEY));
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
  });
}

/**
 * The deployment's own transport, from the environment only. Nothing a tenant
 * can write influences it.
 */
type DeploymentTransport = { kind: "resend"; apiKey: string } | { kind: "smtp"; url: string };

function deploymentTransport(): DeploymentTransport | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (apiKey) return { kind: "resend", apiKey };

  const url = process.env.SMTP_URL;
  if (url) return { kind: "smtp", url };

  return null;
}

async function sendVia(transport: DeploymentTransport, from: string, message: OutboundMessage) {
  if (transport.kind === "resend") {
    await sendViaResend(transport.apiKey, from, message);
    return;
  }
  await sendViaSmtp(transport.url, from, message);
}

/**
 * Whose daily share an organisation's mail counts against: its earliest master admin, or
 * the organisation itself when it has none.
 */
async function mailAllowanceOwner(organizationId: string): Promise<MailOwner> {
  const [owner] = await db
    .select({ id: user.id, registeredAt: user.createdAt })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), isStoredCreatorRole(member.role)))
    .orderBy(asc(member.createdAt))
    .limit(1);
  return owner ?? { id: organizationId, registeredAt: null };
}

/**
 * Sends mail *on behalf of an organisation* — invitations and stock alerts.
 *
 * The organisation's own stored Resend key and `from` take precedence, which is
 * the point: an invitation to join Acme should arrive from Acme. That is only
 * safe because the message concerns that organisation. Account-level mail must use sendAccountEmail instead.
 *
 * The stored `from` is honoured only together with the organisation's own key,
 * where Resend checks it against domains that account has verified. On the
 * deployment's transport it would let any tenant send as any address.
 *
 * A stock alert passes the settings its recipients were chosen by, so that a key removed
 * meanwhile cannot move the message to the deployment's transport.
 */
export async function sendEmail(
  message: OutboundMessage,
  organizationId: string,
  alertSettings?: EmailConfig,
): Promise<void> {
  const config = alertSettings ?? (await readEmailConfig(organizationId));
  const apiKey = config.resendApiKey?.trim();

  if (apiKey) {
    // A key that cannot be opened fails the send; it must not fall back to the deployment's account.
    const opened = openSettingSecret(organizationId, EMAIL_SETTINGS_KEY, apiKey);
    await sendViaResend(opened, config.from?.trim() || DEFAULT_FROM, message);
    return;
  }

  const transport = deploymentTransport();
  if (transport) {
    const slot = takeDeploymentMailSlot(await mailAllowanceOwner(organizationId), alertSettings !== undefined);
    if ("refusal" in slot) throw new Error(slot.refusal);
    await sendVia(transport, DEFAULT_FROM, message);
    return;
  }

  throw new Error(
    "Email is not configured: add a Resend API key in Settings, or set RESEND_API_KEY or SMTP_URL.",
  );
}

/**
 * Sends mail *about an account* — password reset and magic-link sign-in.
 *
 * Deliberately ignores every organisation: no membership lookup, no stored
 * settings, no tenant-supplied `from`. These messages carry credentials for one
 * person's account and are addressed to that person, so the only transport
 * entitled to carry them is the deployment's own.
 *
 * The trade-off is explicit: a deployment that configured mail only through a
 * per-organisation Resend key now has to set RESEND_API_KEY or SMTP_URL for
 * account mail to send at all. Failing loudly is the intended behaviour — see
 * the throw below.
 */
export async function sendAccountEmail(message: OutboundMessage): Promise<void> {
  const transport = deploymentTransport();

  if (!transport) {
    throw new Error(
      "Account email is not configured: set RESEND_API_KEY or SMTP_URL. " +
        "An organisation's own Resend key is deliberately not used for " +
        "password reset or sign-in links.",
    );
  }

  await sendVia(transport, DEFAULT_FROM, message);
}

/**
 * True when a send would reach a transport. Used to hide UI that cannot work.
 *
 * Note this answers the question for *organisation* mail, which may ride on a
 * stored key. Account mail needs a deployment transport specifically.
 */
export async function isEmailConfigured(organizationId: string): Promise<boolean> {
  if (deploymentTransport()) return true;
  const config = await readEmailConfig(organizationId);
  return Boolean(config.resendApiKey?.trim());
}
