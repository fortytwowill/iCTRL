/**
 * Stock status and alert wording, shared by the alert dispatcher and the AI
 * snapshot. Pure on purpose (its one import is the import-free message list):
 * src/test/stockStatusParity.test.ts imports it into the client project (lib
 * ES2020), so no `.at()`, `replaceAll` or `Object.hasOwn` here.
 *
 * Every composed English line is plain ASCII, and SMS is always English. One
 * non-GSM character makes a whole SMS UCS-2 (70 characters per segment instead
 * of 160), so `x` and `...` replace the multiplication sign and the ellipsis.
 */

import { messages, type Language } from "./messages.js";

export type StockStatus = "out" | "low" | "over" | "ok";

export interface AbcThresholds {
  A: number;
  B: number;
  C: number;
}

/** Mirrors DEFAULT_ABC_THRESHOLDS in src/types/inventory.ts; src/test/stockStatusParity.test.ts fails if they diverge. */
export const DEFAULT_ABC_THRESHOLDS: AbcThresholds = { A: 10, B: 15, C: 20 };

export interface StockLevels {
  amount: number;
  optimalInventory: number;
  abcCurve: string;
}

export const ALERT_KINDS = [
  "out_of_stock",
  "low_stock",
  "overstock",
  "back_in_stock",
  "item_added",
  "item_removed",
  "checkout_recorded",
  "return_recorded",
  "restock_received",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export type MovementKind = "checkout_recorded" | "return_recorded" | "restock_received";

export const ALERT_SETTINGS_KEY = "alerts";

export type AlertRules = Record<AlertKind, { email: boolean; sms: boolean }>;

export interface StockChange {
  itemCode: string;
  description: string;
  /** null: created by this request. */
  before: StockLevels | null;
  /** null: deleted by this request. */
  after: StockLevels | null;
  movement?: { kind: MovementKind; quantity: number };
}

export interface AlertLine {
  kind: AlertKind;
  line: string;
}

/** Same precedence as getStockStatus in src/pages/Dashboard.tsx. */
export function stockStatus(levels: StockLevels, thresholds: AbcThresholds): StockStatus {
  if (levels.amount === 0) return "out";
  const curve = levels.abcCurve;
  let percent = DEFAULT_ABC_THRESHOLDS.C;
  if (curve === "A" || curve === "B" || curve === "C") {
    const configured = thresholds[curve];
    percent =
      typeof configured === "number" && Number.isFinite(configured)
        ? configured
        : DEFAULT_ABC_THRESHOLDS[curve];
  }
  if (levels.amount <= (levels.optimalInventory * percent) / 100) return "low";
  if (levels.amount > levels.optimalInventory) return "over";
  return "ok";
}

/** Every kind, each channel true only when stored as literally `true`. */
export function alertRulesFrom(raw: Record<string, unknown>): AlertRules {
  const rules = {} as AlertRules;
  for (const kind of ALERT_KINDS) {
    const stored = raw[kind];
    const channels = stored !== null && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
    rules[kind] = { email: channels.email === true, sms: channels.sms === true };
  }
  return rules;
}

const LABEL_MAX = 80;

/**
 * A subject is a header line, and RFC 5322 caps a line at 998 octets; strict
 * SMTP servers reject anything longer, dropping the alert. Nodemailer only
 * folds at whitespace, so an unbroken long item code stays on one line.
 * 120 code points is at most 480 octets and stays readable in a client.
 */
const SUBJECT_MAX = 120;

/** Cuts to `max` code points, so a surrogate pair (an emoji) is never halved. */
function truncate(value: string, max: number): string {
  const points = Array.from(value);
  return points.length <= max ? value : `${points.slice(0, max - 3).join("")}...`;
}

/** Member-written text for one alert line: a line break in it could pass for a second event. */
function inline(value: string): string {
  return truncate(value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " "), LABEL_MAX);
}

export function alertLines(change: StockChange, thresholds: AbcThresholds, language: Language = "en"): AlertLine[] {
  const text = messages[language];
  const { itemCode, description, before, after, movement } = change;
  const label = description ? `${inline(itemCode)} ${inline(description)}` : inline(itemCode);
  const lines: AlertLine[] = [];

  if (before === null && after) {
    lines.push({ kind: "item_added", line: text.itemAdded(label, after.amount) });
  }
  if (before && after === null) {
    lines.push({ kind: "item_removed", line: text.itemRemoved(label) });
  }
  if (movement && after) {
    const q = movement.quantity;
    if (movement.kind === "checkout_recorded") {
      lines.push({ kind: movement.kind, line: text.checkout(q, label, after.amount) });
    } else if (movement.kind === "return_recorded") {
      lines.push({ kind: movement.kind, line: text.return(q, label, after.amount) });
    } else {
      lines.push({ kind: movement.kind, line: text.restock(q, label, after.amount) });
    }
  }
  if (before && after) {
    const was = stockStatus(before, thresholds);
    const now = stockStatus(after, thresholds);
    if (now === "out" && was !== "out") {
      lines.push({ kind: "out_of_stock", line: text.outOfStock(label) });
    }
    // Out -> low is a recovery, not a new low: it fires back_in_stock below.
    if (now === "low" && (was === "ok" || was === "over")) {
      lines.push({ kind: "low_stock", line: text.lowStock(label, after.amount) });
    }
    if (now === "over" && was !== "over") {
      lines.push({ kind: "overstock", line: text.overstock(label, after.amount, after.optimalInventory) });
    }
    if (was === "out" && now !== "out") {
      lines.push({ kind: "back_in_stock", line: text.backInStock(label, after.amount) });
    }
  }
  return lines;
}

/** Twilio's Body limit. */
const SMS_MAX_CHARS = 1600;

export function smsBody(lines: string[]): string {
  let body = "iCTRL alert";
  for (let i = 0; i < lines.length; i++) {
    const next = `${body}\n${lines[i]}`;
    const remaining = lines.length - i - 1;
    const marker = remaining > 0 ? `\n...and ${remaining} more` : "";
    if (next.length + marker.length > SMS_MAX_CHARS) {
      return `${body}\n...and ${lines.length - i} more`;
    }
    body = next;
  }
  return body;
}

export function emailSubject(lines: string[], language: Language = "en"): string {
  return lines.length === 1
    ? truncate(messages[language].alertSubject(lines[0]), SUBJECT_MAX)
    : messages[language].alertSubjectMany(lines.length);
}

/** One batch can name hundreds of items; a mail body with that many lines is useless and huge. */
const EMAIL_MAX_LINES = 50;

export function emailText(lines: string[], language: Language = "en"): string {
  const text = messages[language];
  const shown = lines.slice(0, EMAIL_MAX_LINES);
  const marker = shown.length < lines.length ? `\n${text.more(lines.length - shown.length)}` : "";
  return `${shown.join("\n")}${marker}\n\n${text.alertFooter}`;
}
