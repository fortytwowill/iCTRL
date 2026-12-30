import { MAX_ALERT_RECIPIENTS } from "../../shared/alerts.js";

export function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export type RecipientsResult = { ok: true; list: string[] } | { ok: false; error: string };

export function parseRecipients(
  value: unknown,
  isValid: (entry: string) => boolean,
  invalidMessage: (entry: string) => string,
): RecipientsResult {
  if (!Array.isArray(value)) return { ok: false, error: "Recipients must be a list" };
  const seen = new Set<string>();
  const list: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") return { ok: false, error: "Recipients must be a list of text values" };
    const entry = raw.trim();
    if (!isValid(entry)) return { ok: false, error: invalidMessage(entry) };
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(entry);
  }
  if (list.length > MAX_ALERT_RECIPIENTS) {
    return { ok: false, error: `Add at most ${MAX_ALERT_RECIPIENTS} recipients` };
  }
  return { ok: true, list };
}
