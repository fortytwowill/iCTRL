import { test, expect, type Page } from "@playwright/test";

/**
 * The splash in index.html, seen with the app held back. No watch() here: the
 * aborted entry script logs a console error.
 */
async function splashBackground(page: Page): Promise<string> {
  await page.route("**/src/main.tsx*", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#root .boot-splash img")).toBeVisible();
  return page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
}

test("the splash follows the saved dark scheme", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mantine-color-scheme-value", "dark"));
  expect(await splashBackground(page)).toBe("rgb(36, 36, 36)");
});

test.describe("when the system prefers dark", () => {
  test.use({ colorScheme: "dark" });

  test("a saved light scheme wins", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("mantine-color-scheme-value", "light"));
    expect(await splashBackground(page)).toBe("rgb(255, 255, 255)");
  });

  test("nothing saved follows the system", async ({ page }) => {
    expect(await splashBackground(page)).toBe("rgb(36, 36, 36)");
  });
});
