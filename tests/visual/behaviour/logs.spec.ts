import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, seedInventory, watch } from "./helpers";

/** The log date range and the period picker that builds it, against real `timestamptz` rows. */

function localDay(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

test("a period of today..today returns today's rows", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "dates");
  await seedInventory(page);

  const today = localDay(new Date());

  const pick = async (start: string, end: string) => {
    await page.getByRole("button", { name: /^Period:/ }).click();
    await page.getByLabel("Start date").fill(start);
    await page.getByLabel("End date").fill(end);
    await page.getByRole("button", { name: "Apply period" }).click();
  };
  const rows = page.getByText(/Transaction ID:/);

  await gotoApp(page, "/logs/output");
  await expect(rows).toHaveCount(2);

  await pick(today, today);
  await expect(page.getByRole("button", { name: /^Period:/ })).not.toContainText("All dates");
  await expect(rows).toHaveCount(2);

  // The end is exclusive: a range ending yesterday must leave today out.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  await pick(localDay(yesterday), localDay(yesterday));
  await expect(rows).toHaveCount(0);
  await expect(page.getByText("No output transactions found")).toBeVisible();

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
