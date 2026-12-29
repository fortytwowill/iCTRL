// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  alertLines,
  emailSubject,
  emailText,
  smsBody,
  type StockChange,
} from "./stock-rules.js";
import { DEFAULT_ABC_THRESHOLDS, type StockLevels } from "../../shared/stock.js";

const lv = (amount: number, optimalInventory = 100, abcCurve = "C"): StockLevels => ({
  amount,
  optimalInventory,
  abcCurve,
});

const change = (
  before: StockLevels | null,
  after: StockLevels | null,
  extra: Partial<StockChange> = {},
): StockChange => ({
  itemCode: "X-1",
  description: "Widget",
  before,
  after,
  ...extra,
});

const kinds = (c: StockChange) => alertLines(c, DEFAULT_ABC_THRESHOLDS).map((l) => l.kind);

describe("alertLines", () => {
  it("ok -> low fires low_stock", () => {
    expect(kinds(change(lv(50), lv(20)))).toEqual(["low_stock"]);
  });

  it("out -> low fires only back_in_stock", () => {
    expect(kinds(change(lv(0), lv(5)))).toEqual(["back_in_stock"]);
  });

  it("low -> out fires out_of_stock", () => {
    expect(kinds(change(lv(5), lv(0)))).toEqual(["out_of_stock"]);
  });

  it("ok -> over fires overstock", () => {
    expect(kinds(change(lv(50), lv(150)))).toEqual(["overstock"]);
  });

  it("out -> over fires back_in_stock and overstock", () => {
    expect(kinds(change(lv(0), lv(150)))).toEqual(["overstock", "back_in_stock"]);
  });

  it("over -> ok fires nothing", () => {
    expect(kinds(change(lv(150), lv(50)))).toEqual([]);
  });

  it("creating an item at zero fires only item_added", () => {
    expect(kinds(change(null, lv(0)))).toEqual(["item_added"]);
  });

  it("deleting fires only item_removed", () => {
    expect(kinds(change(lv(0), null))).toEqual(["item_removed"]);
  });

  it("puts a checkout line before its threshold line", () => {
    const lines = alertLines(
      change(lv(5), lv(0), { movement: { kind: "checkout_recorded", quantity: 5 } }),
      DEFAULT_ABC_THRESHOLDS,
    );
    expect(lines.map((l) => l.line)).toEqual([
      "Checkout: 5 x X-1 Widget (0 left)",
      "Out of stock: X-1 Widget",
    ]);
  });

  it("shortens a long description to 80 characters", () => {
    const [l] = alertLines(change(null, lv(1), { description: "d".repeat(200) }), DEFAULT_ABC_THRESHOLDS);
    expect(l.line).toBe(`Item added: X-1 ${"d".repeat(77)}... (1 on hand)`);
  });

  it("cuts a long description between code points, never inside an emoji", () => {
    const [l] = alertLines(change(null, lv(1), { description: "🧰".repeat(100) }), DEFAULT_ABC_THRESHOLDS);
    expect(l.line).toBe(`Item added: X-1 ${"🧰".repeat(77)}... (1 on hand)`);
  });
});

describe("emailSubject", () => {
  it("names the one event", () => {
    expect(emailSubject(["Low stock: X-1 Widget (1 on hand)"])).toBe(
      "iCTRL alert: Low stock: X-1 Widget (1 on hand)",
    );
  });

  it("counts events instead of joining them", () => {
    expect(emailSubject(["a", "b", "c"])).toBe("iCTRL alert: 3 inventory events");
  });

  it("keeps a single subject under the header-line limit", () => {
    // Nodemailer folds only at whitespace, so an unbroken 1100-character item
    // code reached the SMTP server as one 1102-octet Subject line.
    const subject = emailSubject([`Item added: ${"Z".repeat(1100)} (1 on hand)`]);
    expect(Array.from(subject).length).toBe(120);
    expect(subject.endsWith("...")).toBe(true);
    expect(Buffer.byteLength(subject, "utf8")).toBeLessThan(998);
  });

  it("does not cut an emoji in half", () => {
    const subject = emailSubject([`Item added: ${"🧰".repeat(100)}`]);
    expect(subject.endsWith("...")).toBe(true);
    expect(/[\uD800-\uDBFF]$/.test(subject.slice(0, -3))).toBe(false);
  });
});

describe("emailText", () => {
  it("caps a long batch and counts the lines it dropped", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`);
    const text = emailText(lines);

    expect(text.split("\n")).toHaveLength(53); // 50 lines, marker, blank, footer
    expect(text).toContain("...and 10 more");
    expect(text).not.toContain("line 50");
  });

  it("leaves a short message alone", () => {
    expect(emailText(["a", "b"])).toBe(
      "a\nb\n\nSent by iCTRL. A master admin can change which alerts are sent under Configurations.",
    );
  });
});

describe("smsBody", () => {
  it("returns a short body whole", () => {
    expect(smsBody(["a", "b"])).toBe("iCTRL alert\na\nb");
  });

  it("stays within 1600 characters and counts the dropped lines", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `${i}`.padEnd(100, "x"));
    const body = smsBody(lines);
    expect(body.length).toBeLessThanOrEqual(1600);
    const kept = body.split("\n").length - 2; // header and marker
    expect(body.endsWith(`...and ${lines.length - kept} more`)).toBe(true);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(lines.length);
  });
});

// Item codes are member-written and unlimited, and each line goes into a text message and a mail.
describe("alertLines member-written text", () => {
  it("keeps one event on one short line", () => {
    const [{ line }] = alertLines(
      {
        itemCode: `X-1\r\nReply STOP\u2028now ${"9".repeat(500)}`,
        description: "Widget\n\tblue",
        before: null,
        after: { amount: 1, optimalInventory: 10, abcCurve: "C" },
      },
      DEFAULT_ABC_THRESHOLDS,
    );

    expect(line).not.toMatch(/[\r\n\t\u2028]/);
    expect(line).toMatch(/^Item added: X-1 Reply STOP now 9+\.\.\. Widget blue \(1 on hand\)$/);
    expect(line.length).toBeLessThan(200);
  });
});
