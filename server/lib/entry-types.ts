/**
 * The kinds of row the stock ledger (transaction_logs) holds, and what each
 * kind means. Every rule that depends on a row's kind reads this table instead
 * of comparing strings, so adding or changing a kind is one edit here.
 *
 * - `side` is the row's `transaction_type`: `restock` rows add stock, `checkout`
 *   rows remove it. Routes never write the two columns separately; they spread
 *   `ledgerEntry(kind)`, so a row's side always matches its kind.
 * - `project` marks the kinds that move units into or out of a project's
 *   allocation. Only these count toward what a project still holds
 *   (OUTSTANDING_QUANTITY in ./ledger.ts) and only these can be moved to
 *   another project from the logs screen.
 *
 * The two adjustment kinds are corrections written when an item's amount is
 * edited directly; they move stock but are neither a restock nor a checkout.
 * Rows written before entry_type existed have it null and are read by
 * `transaction_type` alone.
 *
 * Pure and import-free on purpose: src/test/entryTypeParity.test.ts imports it
 * into the client project (lib ES2020) to check the client's copy,
 * ENTRY_TYPES in src/types/inventory.ts.
 */
export const ENTRY_TYPES = {
  added_item: { side: "restock", project: false },
  restock: { side: "restock", project: false },
  return: { side: "restock", project: true },
  checkout: { side: "checkout", project: true },
  adjustment_in: { side: "restock", project: false },
  adjustment_out: { side: "checkout", project: false },
} as const;

export type EntryType = keyof typeof ENTRY_TYPES;
export type LedgerSide = (typeof ENTRY_TYPES)[EntryType]["side"];

/** The two kind columns of a new ledger row. */
export function ledgerEntry<K extends EntryType>(
  entryType: K,
): { transactionType: (typeof ENTRY_TYPES)[K]["side"]; entryType: K } {
  return { transactionType: ENTRY_TYPES[entryType].side, entryType };
}

/** The kinds that move a project's allocation: checkouts and returns. */
export const PROJECT_ENTRY_TYPES = (Object.keys(ENTRY_TYPES) as EntryType[]).filter(
  (kind) => ENTRY_TYPES[kind].project,
);

/** Whether a stored row's kind moves a project's allocation. Null (a pre-entry_type row) does not. */
export function movesProjectAllocation(entryType: string | null): boolean {
  return entryType !== null && (PROJECT_ENTRY_TYPES as string[]).includes(entryType);
}
