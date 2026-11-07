import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, seedInventory, watch } from "./helpers";

/**
 * The dashboard's filter bar and the low-stock banner above it. Every case
 * here is a defect a real pointer found and jsdom could not: Mantine renders
 * its dropdown into a portal that jsdom reports as hidden, and the clear
 * button that swallowed clicks only exists once the control has a width.
 */

test("the low-stock banner lands on a filtered dashboard", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "ds-banner");
  await seedInventory(page);
  await gotoApp(page, "/");

  // "View items" had nowhere to land: the dashboard could not read a stock
  // filter from the URL, so the link went to an unfiltered page.
  const link = page.getByRole("link", { name: "View items" });
  await expect(link).toBeVisible();
  await link.click();

  await expect(page).toHaveURL(/\/\?stock=low$/);
  await expect(page.locator('input[placeholder="Stock"]')).toHaveValue("Low Stock");
  await expect(page.getByText("LOW-0001")).toBeVisible();

  const rows = await page.locator("tbody tr").count();
  expect(rows, "the filter matched nothing").toBeGreaterThan(0);
  expect(rows, "the filter matched everything").toBeLessThan(10);

  drain(problems);
});

test("the ABC select opens from its centre instead of clearing", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "ds-abc");
  await seedInventory(page);
  await gotoApp(page, "/");

  const abc = page.locator('input[placeholder="ABC"]');
  await abc.click();
  await page.getByRole("option", { name: "A", exact: true }).click();
  await expect(abc).toHaveValue("A");

  // At 100px the 22px clear button sat at the horizontal centre of the input,
  // so a click aimed at the control cleared the filter instead of opening it.
  const centre = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[placeholder="ABC"]')!;
    const box = input.getBoundingClientRect();
    const element = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { className: String(element?.className ?? "") };
  });
  expect(centre.className).not.toContain("InputClearButton");

  await page.mouse.click(0, 0);
  const box = (await abc.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await expect(page.getByRole("option", { name: "All ABC" })).toBeVisible();
  await expect(abc, "clicking the centre cleared the filter").toHaveValue("A");

  drain(problems);
});

test("the Locations button navigates without reloading the document", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "ds-nav");
  await seedInventory(page);
  await gotoApp(page, "/");

  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).__spaMarker = "alive";
  });

  // It was a plain anchor, so it reloaded the document and tore the SPA down
  // — losing the query cache and the session's in-memory state on every use.
  await page.getByRole("main").getByRole("link", { name: "Locations" }).click();
  await expect(page).toHaveURL(/\/locations$/);

  const marker = await page.evaluate(
    () => (window as unknown as Record<string, unknown>).__spaMarker ?? null,
  );
  expect(marker, "the document reloaded, so the SPA was torn down").toBe("alive");

  drain(problems);
});

test("the Location filter resets pagination and offers no retired location", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "ds-loc");
  await seedInventory(page);

  // A retired location: kept for history, and not offered for new work. The
  // filter used to list it like any other, which was the only effect
  // `locations.is_active` had anywhere outside its own badge.
  await page.evaluate(async () => {
    await fetch("/api/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: "Old Annex", is_active: false }),
    });
  });

  await gotoApp(page, "/");

  const location = page.locator('input[placeholder="Location"]');
  await location.click();
  const offered = await page.getByRole("option").allInnerTexts();
  expect(offered).toContain("Main Depot");
  expect(offered, "a retired location is still offered").not.toContain("Old Annex");

  await page.getByRole("option", { name: "Main Depot", exact: true }).click();

  const pageLabel = page.getByText(/^Page \d+ of \d+$/);
  if (await pageLabel.count()) {
    await expect(pageLabel.first()).toContainText("Page 1 of");
  }

  // Filtering to a location with no items used to report "No items in
  // inventory", which told the user their stocked inventory was empty.
  await location.click();
  await page.getByRole("option", { name: "North Yard", exact: true }).click();
  await expect(page.getByText("No items match your filters")).toBeVisible();
  await expect(page.getByText("No items in inventory")).toHaveCount(0);

  drain(problems);
});
