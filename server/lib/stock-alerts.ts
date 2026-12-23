import { runBackground } from "./background.js";
import { logError } from "./error-reporting.js";
import { readAbcThresholds } from "./abc-thresholds.js";
import { readEmailConfig, sendEmail } from "./email.js";
import { readSettingObject } from "./org-settings.js";
import { takeStockAlertSlot } from "./rate-limit.js";
import { stringList } from "./recipients.js";
import { readSmsConfig, sendSms, smsReady } from "./sms.js";
import {
  ALERT_SETTINGS_KEY,
  alertLines,
  alertRulesFrom,
  emailSubject,
  emailText,
  smsBody,
  type AlertRules,
  type StockChange,
} from "./stock-rules.js";

export async function readAlertRules(organizationId: string): Promise<AlertRules> {
  return alertRulesFrom(await readSettingObject(organizationId, ALERT_SETTINGS_KEY));
}

/**
 * Sends the alerts a set of committed stock changes earned. A channel sends
 * only when it is switched on and has recipients; each recipient gets their own
 * message (so addresses are not disclosed to each other), and one failing
 * recipient does not stop the others.
 */
export async function deliverStockAlerts(organizationId: string, changes: StockChange[]): Promise<void> {
  const rules = await readAlertRules(organizationId);
  if (!Object.values(rules).some((r) => r.email || r.sms)) return;

  const [thresholds, email, sms] = await Promise.all([
    readAbcThresholds(organizationId),
    readEmailConfig(organizationId),
    readSmsConfig(organizationId),
  ]);

  const alerts = changes.flatMap((c) => alertLines(c, thresholds));
  const emailLines = alerts.filter((a) => rules[a.kind].email).map((a) => a.line);
  const smsLines = alerts.filter((a) => rules[a.kind].sms).map((a) => a.line);

  const sends: Promise<void>[] = [];
  // Over the limit a message is dropped; the stock write itself has already happened.
  let dropped = 0;
  const admit = (channel: "email" | "SMS", recipients: string[]) =>
    recipients.filter(() => {
      const admitted = "release" in takeStockAlertSlot(organizationId, channel);
      if (!admitted) dropped++;
      return admitted;
    });
  const emailRecipients = email?.enabled === true ? stringList(email.alertRecipients) : [];
  if (emailLines.length > 0) {
    const message = { subject: emailSubject(emailLines), text: emailText(emailLines) };
    for (const to of admit("email", emailRecipients)) sends.push(sendEmail({ to, ...message }, organizationId));
  }
  if (smsLines.length > 0 && smsReady(sms)) {
    const body = smsBody(smsLines);
    for (const to of admit("SMS", sms.alertRecipients)) sends.push(sendSms(sms, to, body));
  }

  if (dropped > 0) {
    logError("stock alert limit reached", new Error(`${dropped} messages not sent`), organizationId);
  }
  for (const result of await Promise.allSettled(sends)) {
    if (result.status === "rejected") logError("stock alert delivery failed", result.reason, organizationId);
  }
}

/**
 * Off the request path: the response never waits on a mail or SMS provider, and
 * a provider failure is logged, never surfaced. Call only after the transaction
 * has committed, so a rolled-back write cannot alert.
 */
export function dispatchStockAlerts(organizationId: string, changes: StockChange[]): void {
  if (changes.length === 0) return;
  runBackground("stock alerts", () => deliverStockAlerts(organizationId, changes), organizationId);
}
