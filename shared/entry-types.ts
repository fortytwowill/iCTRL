/**
 * The kinds of row the stock ledger (transaction_logs) holds. Every rule that depends on a
 * row's kind reads this table instead of comparing strings.
 *
 * - `side` is the row's `transaction_type`: `restock` adds stock, `checkout` removes it.
 * - `project`: the row moves units into or out of a project's allocation. Only these count
 *   toward what a project still holds, and only these can be moved to another project.
 * - `correction`: written when an item's amount is edited directly. It moves stock but is
 *   neither a restock nor a checkout, and counting it as one would overstate either. There
 *   are two so that an upward correction never lands on the outgoing side.
 *
 * Rows written before entry_type existed have it null and are read by `transaction_type` alone.
 */
export const ENTRY_TYPES = {
  added_item: { side: "restock", project: false, correction: false },
  restock: { side: "restock", project: false, correction: false },
  return: { side: "restock", project: true, correction: false },
  checkout: { side: "checkout", project: true, correction: false },
  adjustment_in: { side: "restock", project: false, correction: true },
  adjustment_out: { side: "checkout", project: false, correction: true },
} as const;

export type EntryType = keyof typeof ENTRY_TYPES;

/** The row an item is created with: its opening stock, not a movement. */
export const OPENING_ENTRY_TYPE = "added_item" satisfies EntryType;

export function ledgerEntry<K extends EntryType>(
  entryType: K,
): { transactionType: (typeof ENTRY_TYPES)[K]["side"]; entryType: K } {
  return { transactionType: ENTRY_TYPES[entryType].side, entryType };
}

export const PROJECT_ENTRY_TYPES = (Object.keys(ENTRY_TYPES) as EntryType[]).filter(
  (kind) => ENTRY_TYPES[kind].project,
);

/** The table row for a stored kind; undefined for a pre-entry_type row or an unknown value. */
export function entryTypeInfo(entryType: string | null | undefined) {
  return entryType && Object.prototype.hasOwnProperty.call(ENTRY_TYPES, entryType)
    ? ENTRY_TYPES[entryType as EntryType]
    : undefined;
}

export function movesProjectAllocation(entryType: string | null): boolean {
  return entryTypeInfo(entryType)?.project === true;
}
