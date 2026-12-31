import { useRef, useState } from "react";
import type { Item } from "@/types/inventory";

export interface CheckoutLine {
  item: Item;
  quantity: number;
}

export type ScannerPrefill =
  | { kind: "checkout"; projectId: string; items: { itemCode: string; quantity: number }[] }
  | { kind: "return"; projectId: string; itemCode: string; quantity: number };

export function addScan(lines: readonly CheckoutLine[], item: Item): { lines: CheckoutLine[]; added: boolean } {
  const current = lines.find((line) => line.item.item_code === item.item_code);
  if (!current) return { lines: [...lines, { item, quantity: 1 }], added: true };

  const added = current.quantity < item.amount;
  // The scan brought fresh stock, which may be less than the cart already holds.
  const quantity = added ? current.quantity + 1 : Math.max(1, Math.min(current.quantity, item.amount));
  return { lines: lines.map((line) => (line === current ? { item, quantity } : line)), added };
}

export function restoreLine(lines: readonly CheckoutLine[], line: CheckoutLine, index: number): CheckoutLine[] {
  if (lines.some((existing) => existing.item.item_code === line.item.item_code)) return [...lines];
  return [...lines.slice(0, index), line, ...lines.slice(index)];
}

export function useCheckoutCart() {
  const [lines, setLines] = useState<readonly CheckoutLine[]>([]);
  // A scan finishes after a request and an undo runs seconds later: both must see the cart as it is then.
  const latest = useRef(lines);
  const update = (next: readonly CheckoutLine[]) => {
    latest.current = next;
    setLines(next);
  };

  return {
    lines,
    setLines: (next: readonly CheckoutLine[]) => update(next),
    scan: (item: Item): boolean => {
      const { lines: next, added } = addScan(latest.current, item);
      update(next);
      return added;
    },
    changeQuantity: (code: string, delta: number) =>
      update(
        latest.current.map((line) =>
          line.item.item_code === code
            ? { ...line, quantity: Math.max(1, Math.min(line.item.amount, line.quantity + delta)) }
            : line,
        ),
      ),
    remove: (code: string): (() => void) => {
      const index = latest.current.findIndex((line) => line.item.item_code === code);
      const removed = latest.current[index];
      if (!removed) return () => {};
      update(latest.current.filter((line) => line !== removed));
      return () => update(restoreLine(latest.current, removed, index));
    },
    clear: (): (() => void) => {
      const cleared = latest.current;
      update([]);
      return () => {
        if (latest.current.length === 0) update(cleared);
      };
    },
  };
}
