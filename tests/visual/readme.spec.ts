import { expect, test, type Page } from "@playwright/test";

/**
 * Captures the README's pictures (docs/screenshots/) from the organisation that
 * seed.setup.ts fills.
 *
 * It writes into the repository, so no default project runs it: the `readme`
 * project in playwright.config.ts exists only when README_SCREENSHOTS is set.
 *
 * Each picture is the 1280x900 viewport, not the full page, and is taken only
 * after the rows the seed created are on screen, so a half-loaded table cannot
 * end up in the README.
 */

const DIRECTORY = "docs/screenshots";

/** The key the theme matrix in routes.spec.ts sets: Mantine reads it before first paint. */
async function useScheme(page: Page, scheme: "light" | "dark") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("mantine-color-scheme-value", value);
  }, scheme);
}

async function capture(page: Page, name: string) {
  // The UI face comes from Google Fonts; a capture taken before it arrives
  // shows the fallback face instead.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${DIRECTORY}/${name}.png`, animations: "disabled" });
}

test.describe("README pictures", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`dashboard, ${scheme}`, async ({ page }) => {
      await useScheme(page, scheme);
      await page.goto("/");
      await expect(page.getByText("Inventory Dashboard", { exact: true }).first()).toBeVisible();
      // Twelve seeded items; the eighth row is the last one inside the viewport.
      await expect(page.locator("tbody tr").nth(7)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-mantine-color-scheme", scheme);
      await capture(page, `dashboard-${scheme}`);
    });
  }

  test("output logs", async ({ page }) => {
    await useScheme(page, "light");
    await page.goto("/logs/output");
    await expect(page.getByText("Output Logs", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Transaction ID:/).first()).toBeVisible();
    await capture(page, "logs-output");
  });

  test("locations", async ({ page }) => {
    await useScheme(page, "light");
    await page.goto("/locations");
    await expect(page.getByText("Add Location", { exact: true }).first()).toBeVisible();
    // Three seeded locations.
    await expect(page.locator("tbody tr").nth(2)).toBeVisible();
    await capture(page, "locations");
  });

  test("configurations", async ({ page }) => {
    await useScheme(page, "light");
    await page.goto("/configurations");
    await expect(page.getByText("Outbound email", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Outbound SMS (Twilio)", { exact: true }).first()).toBeVisible();
    await capture(page, "configurations");
  });

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("landing", async ({ page }) => {
      await useScheme(page, "light");
      await page.goto("/");
      await expect(page.getByText("Track every item leaving the warehouse").first()).toBeVisible();
      await capture(page, "landing");
    });
  });
});
