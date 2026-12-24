import { describe, expect, it, vi } from "vitest";

vi.mock("../db/index.js", () => {
  const query: Record<string, unknown> = {};
  for (const step of ["select", "from", "where", "innerJoin", "orderBy", "limit"]) query[step] = () => query;
  query.catch = (handle: (e: Error) => unknown) => Promise.reject(new Error("db down")).catch(handle);
  return {
    get accountDb() {
      return (this as { db?: unknown }).db;
    },
    db: query };
});

const { accountLanguage, organizationLanguage } = await import("./account-language.js");

describe("when the language lookup fails", () => {
  it("answers as if no language were saved, so the message still goes out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await accountLanguage("a@example.test")).toBeNull();
    expect(await organizationLanguage("org-1")).toBe("en");
  });
});
