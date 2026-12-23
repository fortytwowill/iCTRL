import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, watch } from "./helpers";

/**
 * A brand-new account signs up with no membership. Before this flow, the app
 * shell rendered with every org-scoped request answering 403 and no screen
 * offered a way to create the first organisation.
 */
test("a first sign-in creates its organisation through the UI", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "create-org", { signUpOnly: true });

  await gotoApp(page, "/");
  await expect(page.getByRole("heading", { name: "Create your organization" })).toBeVisible();

  const suffix = String(Date.now());
  const orgName = `Onboarding Depot ${suffix}`;
  const slug = `onboarding-depot-${suffix}`;
  await page.getByLabel(/Organization name/).fill(orgName);
  await expect(page.getByLabel(/Organization slug/)).toHaveValue(slug);
  await page.getByRole("button", { name: "Create organization" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Inventory Dashboard")).toBeVisible();
  const me = await page.evaluate(() =>
    fetch("/api/auth/me", { credentials: "include" }).then((response) => response.json()),
  );
  expect(me.organization?.name).toBe(orgName);
  expect(me.membership?.role).toBe("master_admin");
  expect(drain(problems), "the onboarding flow produced browser errors").toEqual([]);
});

test("a failed /api/auth/me shows retry instead of organisation creation", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "me-failure", { signUpOnly: true });

  let failMe = true;
  await page.route("**/api/auth/me", async (route) => {
    if (failMe) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "temporarily unavailable" }),
      });
      return;
    }
    await route.continue();
  });

  await gotoApp(page, "/");
  await expect(
    page.getByText("We could not load your organization. Check your connection and try again."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create your organization" })).toHaveCount(0);

  failMe = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Create your organization" })).toBeVisible();
  drain(problems);
});
