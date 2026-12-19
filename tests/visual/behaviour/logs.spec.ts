import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, seedInventory, watch } from "./helpers";

/**
 * The log date range and the period picker that builds it.
 *
 * A period of today..today once returned nothing at all: the server read the
 * bare end day as an instant and compared it inclusively, so the end landed
 * on 00:00 of the end day itself and excluded every row in it. `created_at`
 * is `timestamptz` since migration 0005, so the bounds are now real instants.
 */

function localDay(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

test("a period of today..today returns today's rows", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "dates");
  await seedInventory(page);

  const today = localDay(new Date());

  const unfiltered = await page.evaluate(async () =>
    fetch("/api/inventory/logs", { credentials: "include" }).then((response) => response.json()),
  );
  expect(Array.isArray(unfiltered) && unfiltered.length > 0, "nothing seeded to filter").toBe(true);

  // Through the client's own bounds helper, which is what computes what the
  // server is asked for.
  await gotoApp(page, "/logs/output");
  const sameDay = await page.evaluate(async (day) => {
    const module = await import("/src/lib/logPeriod.ts");
    const bounds = module.getLogPeriodBounds({ startDate: day, endDate: day });
    const params = new URLSearchParams({
      startDate: bounds.startInclusive,
      endDate: bounds.endExclusive,
    });
    const response = await fetch(`/api/inventory/logs?${params}`, { credentials: "include" });
    const rows = await response.json();
    return { status: response.status, count: Array.isArray(rows) ? rows.length : -1 };
  }, today);

  expect(sameDay.status).toBe(200);
  expect(sameDay.count, "today..today still returns nothing").toBeGreaterThan(0);

  // The end really is exclusive: a range ending yesterday must exclude today.
  const yesterday = localDay(new Date(Date.now() - 86_400_000));
  const pastOnly = await page.evaluate(
    async ([start, end]) => {
      const module = await import("/src/lib/logPeriod.ts");
      const bounds = module.getLogPeriodBounds({ startDate: start, endDate: end });
      const params = new URLSearchParams({
        startDate: bounds.startInclusive,
        endDate: bounds.endExclusive,
      });
      const rows = await fetch(`/api/inventory/logs?${params}`, { credentials: "include" }).then((response) =>
        response.json(),
      );
      return Array.isArray(rows) ? rows.length : -1;
    },
    [yesterday, yesterday],
  );

  expect(pastOnly, "a past-only range picked up today's rows").toBe(0);

  drain(problems);
});

test("the period picker's jump selects clamp, follow a correction, and enforce bounds", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "period");
  await seedInventory(page);
  await gotoApp(page, "/logs/input");

  const trigger = page.getByRole("button", { name: /^Period:/ });
  await trigger.click();
  const start = page.getByLabel("Start date");
  await expect(start).toBeVisible();

  const monthJump = page.getByRole("combobox", { name: "Jump to month" });
  const yearJump = page.getByRole("combobox", { name: "Jump to year" });

  // Jumping from 31 January to February used to land on 3 March: the jump
  // set the month on a date the target month is too short to hold.
  await start.fill("2026-01-31");
  await monthJump.click();
  await page.getByRole("option", { name: "February", exact: true }).click();
  await expect(monthJump).toHaveValue("February");

  // A rejected date used to park the jumps on itself for good.
  await start.fill("0001-01-01");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply period" })).toBeDisabled();

  await start.fill("2026-05-20");
  await expect(monthJump).toHaveValue("May");
  await expect(yearJump).toHaveValue("2026");
  await expect(page.getByRole("alert")).toHaveCount(0);

  // The year jump reaches years the data bounds do not contain, so a period
  // can be moved to a year with no rows in it yet.
  await yearJump.click();
  const thisYear = new Date().getFullYear();
  const offered = await page.getByRole("option").allTextContents();
  expect(offered).toContain(String(thisYear - 2));

  await page.getByRole("option", { name: String(thisYear - 2), exact: true }).click();
  await expect(yearJump).toHaveValue(String(thisYear - 2));
  await expect(monthJump).toHaveValue("May");

  drain(problems);
});
