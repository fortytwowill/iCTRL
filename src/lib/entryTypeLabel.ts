import type { TransactionLog } from "@/types/inventory";

/** The i18n key that names a ledger row. A row from before entry_type existed is named by its side. */
export function entryTypeLabelKey(log: Pick<TransactionLog, "entry_type" | "transaction_type">): string {
  if (log.entry_type) return `logs.entryTypes.${log.entry_type}`;
  return log.transaction_type === "checkout" ? "logs.entryTypes.checkout" : "logs.inputFallback";
}
