import { describe, expect, it } from "vitest";
import { ledgerEntry, movesProjectAllocation, type EntryType, ENTRY_TYPES } from "@shared/entry-types";
import i18n from "@/i18n";
import { entryTypeLabelKey } from "@/lib/entryTypeLabel";
import { logTypeLabel } from "@/lib/exportExcel";

describe("ledger entry kinds", () => {
  it("write each kind on its own side of the ledger", () => {
    expect(ledgerEntry("return")).toEqual({ transactionType: "restock", entryType: "return" });
    expect(ledgerEntry("adjustment_out")).toEqual({
      transactionType: "checkout",
      entryType: "adjustment_out",
    });
  });

  it("let only checkouts and returns move a project's allocation", () => {
    const moving = (Object.keys(ENTRY_TYPES) as EntryType[]).filter(movesProjectAllocation);
    expect(moving.sort()).toEqual(["checkout", "return"]);
    expect(movesProjectAllocation(null)).toBe(false);
    expect(movesProjectAllocation("toString")).toBe(false);
  });
});

describe("the name of a ledger row on screen", () => {
  it("exists for every kind and side", () => {
    for (const entry_type of [...(Object.keys(ENTRY_TYPES) as EntryType[]), null]) {
      for (const transaction_type of ["checkout", "restock"] as const) {
        expect(i18n.exists(entryTypeLabelKey({ entry_type, transaction_type }))).toBe(true);
      }
    }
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
