import { describe, expect, it } from "vitest";
import {
  ENTRY_TYPES as SERVER_ENTRY_TYPES,
  ledgerEntry,
  movesProjectAllocation,
} from "../../server/lib/entry-types";
import { ENTRY_TYPES, type EntryType } from "@/types/inventory";
import { logTypeLabel } from "@/lib/exportExcel";

/**
 * The server decides which side a ledger row sits on and which rows move a
 * project's allocation; the logs screens and the edit dialog read the client's
 * copy. If the two disagree, a screen offers a project change the server
 * refuses, or hides one it allows.
 */
describe("ledger entry kinds", () => {
  it("are the same kinds, sides and project flags on client and server", () => {
    const pick = (table: Record<string, { side: string; project: boolean }>) =>
      Object.fromEntries(Object.entries(table).map(([k, v]) => [k, { side: v.side, project: v.project }]));
    expect(pick(ENTRY_TYPES)).toEqual(pick(SERVER_ENTRY_TYPES));
  });

  it("write each kind on its own side of the ledger", () => {
    expect(ledgerEntry("return")).toEqual({ transactionType: "restock", entryType: "return" });
    expect(ledgerEntry("adjustment_out")).toEqual({
      transactionType: "checkout",
      entryType: "adjustment_out",
    });
  });

  it("let only checkouts and returns move a project's allocation", () => {
    const moving = (Object.keys(SERVER_ENTRY_TYPES) as EntryType[]).filter(movesProjectAllocation);
    expect(moving.sort()).toEqual(["checkout", "return"]);
    expect(movesProjectAllocation(null)).toBe(false);
    expect(movesProjectAllocation("toString")).toBe(false);
  });
});

describe("log export Type column", () => {
  it("labels corrections as adjustments, not as stock that came in or left", () => {
    expect(logTypeLabel({ entry_type: "adjustment_out", transaction_type: "checkout" })).toBe("Adjustment");
    expect(logTypeLabel({ entry_type: "adjustment_in", transaction_type: "restock" })).toBe("Adjustment");
  });

  it("keeps the movement labels", () => {
    expect(logTypeLabel({ entry_type: "checkout", transaction_type: "checkout" })).toBe("Output");
    expect(logTypeLabel({ entry_type: "return", transaction_type: "restock" })).toBe("Return");
    expect(logTypeLabel({ entry_type: "restock", transaction_type: "restock" })).toBe("Input");
    expect(logTypeLabel({ entry_type: "added_item", transaction_type: "restock" })).toBe("Input");
  });

  it("reads a row from before entry_type by its side", () => {
    expect(logTypeLabel({ entry_type: null, transaction_type: "checkout" })).toBe("Output");
    expect(logTypeLabel({ entry_type: null, transaction_type: "restock" })).toBe("Input");
  });
});
