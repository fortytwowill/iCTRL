import { describe, expect, it } from "vitest";
import mark from "../../public/favicon.svg?raw";
import page from "../../public/maintenance.html?raw";

describe("the maintenance page", () => {
  it("carries the current mark", () => {
    expect(page, "paste the new public/favicon.svg into public/maintenance.html").toContain(mark.trim());
  });

  it("fetches nothing, since the server behind it is down", () => {
    expect(page).not.toMatch(/<link\b|<img\b|\bsrc=|url\(|@import/);
  });
});
