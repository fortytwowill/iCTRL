import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

/**
 * Renders every route and fails on the failures that only a browser can see.
 *
 * Three checks, in the order they catch things:
 *
 * 1. The page still holds the marker set right after load. Vite's dev server
 *    reloads the page when it discovers a dependency late and re-optimizes,
 *    and during that window it serves modules from two dependency
 *    generations: two copies of React, "Invalid hook call", blank page. The
 *    marker disappearing is that reload, caught directly rather than through
 *    its symptom.
 * 2. No console error and no uncaught exception.
 * 3. #root actually has content, and the route's own text is on screen. A
 *    React tree that throws during render leaves an empty #root while the
 *    HTTP response is still a cheerful 200, so status codes prove nothing
 *    here.
 *
 * Screenshots are attached for a human to look at. There is deliberately no
 * pixel baseline: font rendering differs between a contributor's machine and
 * the CI runner, and a lane that cries wolf gets switched off.
 */

const RELOAD_MARKER = "__ictrlVisualAudit";

type Route = {
  name: string;
  path: string;
  /** Text that proves this route's own component rendered, not a fallback. */
  expectText: string;
};

const PUBLIC_ROUTES: Route[] = [
  { name: "landing", path: "/", expectText: "Track every item leaving the warehouse" },
  { name: "login", path: "/login", expectText: "Welcome to iCTRL" },
  { name: "legal-terms", path: "/legal/terms", expectText: "Terms and Conditions" },
  { name: "legal-privacy", path: "/legal/privacy", expectText: "Privacy Policy" },
];

const AUTHENTICATED_ROUTES: Route[] = [
  { name: "dashboard", path: "/", expectText: "Inventory Dashboard" },
  { name: "scanner", path: "/scanner", expectText: "Scan to check out items" },
  { name: "locations", path: "/locations", expectText: "Manage warehouses and storage locations" },
  { name: "logs-input", path: "/logs/input", expectText: "Input Logs" },
  { name: "logs-output", path: "/logs/output", expectText: "Output Logs" },
  { name: "configurations", path: "/configurations", expectText: "ABC Curve Thresholds" },
  { name: "settings", path: "/manage", expectText: "Configure system parameters" },
  { name: "profile", path: "/profile-settings", expectText: "Profile Settings" },
  { name: "admin-accounts", path: "/admin/accounts", expectText: "User Management" },
];

/**
 * Console noise that is not this application's doing. Keep this list short
 * and specific: every entry is a failure the lane can no longer see.
 */
const IGNORED_CONSOLE = [
  // react-router v6 announcing its v7 defaults. Logged as a warning, but some
  // builds route it through console.error.
  /React Router Future Flag Warning/i,
  // Puter AI is a third-party script loaded from the CDN; an offline CI runner
  // cannot fetch it and that is not a regression in this repository.
  /js\.puter\.com/i,
  // /scanner asks for a camera. A headless runner has none, so getUserMedia
  // rejects with NotFoundError. The page is expected to keep rendering its
  // manual-entry fallback, which the text and #root assertions still check.
  /Scanner error: Error getting userMedia/i,
];

function watchPage(page: Page) {
  const problems: string[] = [];

  const onConsole = (message: ConsoleMessage) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (IGNORED_CONSOLE.some((pattern) => pattern.test(text))) return;
    problems.push(`console.error: ${text}`);
  };

  page.on("console", onConsole);
  page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));

  return problems;
}

async function visit(page: Page, route: Route, problems: string[]) {
  await page.goto(route.path, { waitUntil: "domcontentloaded" });

  // Set after load, checked after settling: if Vite re-optimized and reloaded,
  // this is gone.
  await page.evaluate((key) => {
    (window as unknown as Record<string, boolean>)[key] = true;
  }, RELOAD_MARKER);

  await expect(page.getByText(route.expectText, { exact: false }).first()).toBeVisible();

  const survived = await page.evaluate(
    (key) => Boolean((window as unknown as Record<string, boolean>)[key]),
    RELOAD_MARKER,
  );
  expect(
    survived,
    `${route.path} reloaded after first paint. The dev server almost certainly ` +
      "discovered a dependency late and re-optimized; add it to optimizeDeps.include " +
      "in vite.config.ts.",
  ).toBe(true);

  const rootLength = await page.evaluate(
    () => document.getElementById("root")?.innerHTML.length ?? 0,
  );
  expect(rootLength, `${route.path} rendered an empty #root`).toBeGreaterThan(2000);

  expect(problems, `${route.path} reported browser errors`).toEqual([]);
}

test.describe("public routes", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const route of PUBLIC_ROUTES) {
    test(`renders ${route.name}`, async ({ page }, testInfo) => {
      const problems = watchPage(page);
      await visit(page, route, problems);
      await testInfo.attach(`public-${route.name}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }
});

test.describe("authenticated routes", () => {
  for (const route of AUTHENTICATED_ROUTES) {
    test(`renders ${route.name}`, async ({ page }, testInfo) => {
      const problems = watchPage(page);
      await visit(page, route, problems);
      await testInfo.attach(`auth-${route.name}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }

  // Both themes ship, so both are looked at. Dark mode is where the Mantine v9
  // solid `light` variant changed most.
  for (const scheme of ["light", "dark"] as const) {
    test(`renders the dashboard in ${scheme} mode`, async ({ page }, testInfo) => {
      const problems = watchPage(page);
      await page.addInitScript((value) => {
        window.localStorage.setItem("mantine-color-scheme-value", value);
      }, scheme);

      await visit(page, { name: `dashboard-${scheme}`, path: "/", expectText: "Inventory Dashboard" }, problems);

      expect(
        await page.evaluate(() =>
          document.documentElement.getAttribute("data-mantine-color-scheme"),
        ),
      ).toBe(scheme);

      await testInfo.attach(`dashboard-${scheme}.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }
});
