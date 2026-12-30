import { describe, expect, it } from "vitest";
import { itemQrText, parseQRCode } from "@/lib/qrParser";

describe("QR text", () => {
  it("reads back the labels this app prints", () => {
    expect(parseQRCode(itemQrText("fst-0041"))).toEqual({ type: "item", value: "FST-0041" });
  });

  it("tells a project label and a plain barcode from an item label", () => {
    expect(parseQRCode("Projet: P-1")).toEqual({ type: "project", value: "P-1" });
    expect(parseQRCode(" 0123456789 ")).toEqual({ type: "unknown", value: "0123456789" });
  });
});
