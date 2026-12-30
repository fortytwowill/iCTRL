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

export type AlertRules = Record<AlertKind, { email: boolean; sms: boolean }>;

/** Per channel. Every stock event goes to every recipient, and SMS is billed per message. */
export const MAX_ALERT_RECIPIENTS = 20;
