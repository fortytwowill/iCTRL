import { memberLanguages, organizationLanguage } from "./account-language.js";
import { alertEmailRecipients } from "./alert-recipients.js";
import { runBackground } from "./background.js";
import { logError } from "./error-reporting.js";
import { readAbcThresholds } from "./abc-thresholds.js";
import { isEmailConfigured, readEmailConfig, sendEmail } from "./email.js";
import { readSettingObject } from "./org-settings.js";
import type { Language } from "../../shared/languages.js";
import type { AlertRules } from "../../shared/alerts.js";
import { takeStockAlertSlot } from "./rate-limit.js";
import { openSmsConfig, readSmsConfig, sendSms, smsReady } from "./sms.js";
import {
  ALERT_SETTINGS_KEY,
  alertLines,
  alertRulesFrom,
  emailSubject,
  emailText,
  smsBody,
  type StockChange,
} from "./stock-rules.js";

export async function readAlertRules(organizationId: string): Promise<AlertRules> {
  return alertRulesFrom(await readSettingObject(organizationId, ALERT_SETTINGS_KEY));
}

export async function alertChannelsReady(organizationId: string): Promise<{ emailReady: boolean; smsReady: boolean }> {
  const [email, sms] = await Promise.all([readEmailConfig(organizationId), readSmsConfig(organizationId)]);
  const hasRecipient = (await alertEmailRecipients(organizationId, email)).length > 0;
  return { emailReady: hasRecipient && (await isEmailConfigured(organizationId)), smsReady: smsReady(sms) };
}

/**
 * Sends the alerts a set of committed stock changes earned. A channel sends
 * only when it is switched on and has recipients; each recipient gets their own
 * message (so addresses are not disclosed to each other), and one failing
 * recipient does not stop the others.
 */
export async function deliverStockAlerts(
  organizationId: string,
  userId: string,
  changes: StockChange[],
): Promise<void> {
  const rules = await readAlertRules(organizationId);
  if (!Object.values(rules).some((r) => r.email || r.sms)) return;

  const [thresholds, email, sms] = await Promise.all([
    readAbcThresholds(organizationId),
    readEmailConfig(organizationId),
    readSmsConfig(organizationId),
  ]);

  // SMS stays English: accented text switches Twilio to 70-character segments, each billed.
  const alerts = changes.flatMap((c) => alertLines(c, thresholds));
  const smsLines = alerts.filter((a) => rules[a.kind].sms).map((a) => a.line);
  const emailAlerts = (language: Language) => {
    const lines = changes
      .flatMap((c) => alertLines(c, thresholds, language))
      .filter((a) => rules[a.kind].email)
      .map((a) => a.line);
    return { subject: emailSubject(lines, language), text: emailText(lines, language) };
  };

  const sends: Promise<void>[] = [];
  // Over the limit a message is dropped; the stock write itself has already happened.
  let dropped = 0;
  const admit = (channel: "email" | "SMS", recipients: string[]) =>
    recipients.filter(() => {
      const admitted = "release" in takeStockAlertSlot(organizationId, userId, channel);
      if (!admitted) dropped++;
      return admitted;
    });
  const emailRecipients = alerts.some((a) => rules[a.kind].email)
    ? await alertEmailRecipients(organizationId, email)
    : [];
  if (emailRecipients.length > 0) {
    const [languages, fallback] = await Promise.all([
      memberLanguages(organizationId, emailRecipients),
      organizationLanguage(organizationId),
    ]);
    for (const to of admit("email", emailRecipients)) {
      const message = emailAlerts(languages.get(to.toLowerCase()) ?? fallback);
      sends.push(sendEmail({ to, ...message }, organizationId, email));
    }
  }
  if (smsLines.length > 0 && smsReady(sms)) {
    const body = smsBody(smsLines);
    try {
      const opened = openSmsConfig(organizationId, sms);
      for (const to of admit("SMS", sms.alertRecipients)) sends.push(sendSms(opened, to, body));
    } catch (error) {
      // An unreadable token stops the texts only; the emails above still go out.
      logError("stock alert SMS not sent", error, organizationId);
    }
  }

  if (dropped > 0) {
    logError("stock alert limit reached", new Error(`${dropped} messages not sent`), organizationId);
  }
  for (const result of await Promise.allSettled(sends)) {
    if (result.status === "rejected") logError("stock alert delivery failed", result.reason, organizationId);
  }
}

/**
 * `userId` is who made the changes. Off the request path: the response never waits on a mail or SMS provider, and
 * a provider failure is logged, never surfaced. Call only after the transaction
 * has committed, so a rolled-back write cannot alert.
 */
export function dispatchStockAlerts(organizationId: string, userId: string, changes: StockChange[]): void {
  if (changes.length === 0) return;
  runBackground("stock alerts", () => deliverStockAlerts(organizationId, userId, changes), organizationId);
}
