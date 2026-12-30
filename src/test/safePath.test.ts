import { describe, expect, it } from "vitest";
import { getSafeInternalPath } from "@/lib/authNavigation";

describe("getSafeInternalPath", () => {
  it("keeps a path inside the app, with its query and hash", () => {
    expect(getSafeInternalPath("/logs/input?page=2#top")).toBe("/logs/input?page=2#top");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/x/..//evil.example",
    "/\\",
    "/login?next=/",
    "",
  ])("refuses %j", (path) => {
    expect(getSafeInternalPath(path)).toBeNull();
  });
});
