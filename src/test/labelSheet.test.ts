import { describe, expect, it } from "vitest";
import { labelSheetHtml } from "@/components/labels/labelSheet";
import { PREDEFINED_FORMATS } from "@/lib/labels";

const format = PREDEFINED_FORMATS.find(({ id }) => id === "5164")!; // six labels to a sheet
const label = (code: string) => ({ code, description: `<b>${code}</b>`, qrImage: "data:," });
const print = (count: number) => {
  const html = labelSheetHtml("Labels", Array.from({ length: count }, (_, i) => label(`C${i}`)), format);
  return new DOMParser().parseFromString(html, "text/html");
};

describe("labelSheetHtml", () => {
  it("starts a new grid for each sheet, so every sheet has its top margin", () => {
    const sheets = [...print(7).querySelectorAll(".grid")];
    expect(sheets.map((sheet) => sheet.querySelectorAll(".label").length)).toEqual([6, 1]);
  });

  it("prints a description as text, not as markup", () => {
    const page = print(1);
    expect(page.querySelector("b")).toBeNull();
    expect(page.querySelector(".name")?.textContent).toContain("<b>C0</b>");
  });
});
