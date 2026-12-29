import { describe, expect, it } from "vitest";
import { addScan, restoreLine, type CheckoutLine } from "@/components/scanner/checkoutCart";
import type { Item } from "@/types/inventory";

const item = (code: string, amount = 5) => ({ item_code: code, amount }) as Item;
const line = (code: string, quantity = 1): CheckoutLine => ({ item: item(code), quantity });
const codes = (lines: CheckoutLine[]) => lines.map((entry) => entry.item.item_code);

describe("addScan", () => {
  it("counts a second scan of the same code on one line", () => {
    const { lines, added } = addScan([line("A"), line("B")], item("A"));
    expect(added).toBe(true);
    expect(lines.map(({ quantity }) => quantity)).toEqual([2, 1]);
  });

  it("refuses a scan past the stock on hand", () => {
    const { lines, added } = addScan([line("A", 5)], item("A", 5));
    expect(added).toBe(false);
    expect(lines[0].quantity).toBe(5);
  });

  it("lowers the line when the scan shows less stock than it holds", () => {
    const { lines, added } = addScan([line("A", 5)], item("A", 3));
    expect(added).toBe(false);
    expect(lines[0].quantity).toBe(3);
  });
});

describe("restoreLine", () => {
  it("puts the line back where it was", () => {
    expect(codes(restoreLine([line("A"), line("C")], line("B"), 1))).toEqual(["A", "B", "C"]);
  });

  it("does not add a second line for a code scanned again", () => {
    expect(codes(restoreLine([line("A"), line("B")], line("B"), 0))).toEqual(["A", "B"]);
  });
});
