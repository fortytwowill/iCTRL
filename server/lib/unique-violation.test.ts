// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { isUniqueViolation } from "./unique-violation.js";

/** The shape drizzle-orm 0.45 throws: the postgres-js error rides on `cause`. */
function driverError(fields: { code: string; constraint_name: string }) {
  return new DrizzleQueryError(
    'insert into "items" ("id", "organization_id", "item_code") values ($1, $2, $3)',
    [],
    Object.assign(new Error("database error"), fields),
  );
}

describe("isUniqueViolation", () => {
  it("recognises a duplicate on the named index through drizzle's wrapper", () => {
    expect(
      isUniqueViolation(
        driverError({ code: "23505", constraint_name: "items_org_code_idx" }),
        "items_org_code_idx",
      ),
    ).toBe(true);
  });

  it("does not claim a duplicate on a different index", () => {
    expect(
      isUniqueViolation(
        driverError({ code: "23505", constraint_name: "categories_org_name_idx" }),
        "items_org_code_idx",
      ),
    ).toBe(false);
  });

  it("does not read other database errors as duplicates", () => {
    expect(
      isUniqueViolation(
        driverError({ code: "23514", constraint_name: "items_org_code_idx" }),
        "items_org_code_idx",
      ),
    ).toBe(false);
  });

  it("answers false for errors that carry no database fields", () => {
    expect(isUniqueViolation(new Error("boom"), "items_org_code_idx")).toBe(false);
    expect(isUniqueViolation(null, "items_org_code_idx")).toBe(false);
  });
});
