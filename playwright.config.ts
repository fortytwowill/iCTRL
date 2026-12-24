import { defineConfig, devices } from "@playwright/test";

/**
 * Visual audit: render every route in a real browser and fail if one comes up
 * blank or noisy.
 *
 * This exists because the type checker, the unit suite and `bun run build` all
 * passed green through two separate blank-page regressions. Both came from
 * Vite handing the app two copies of React in dev, and neither is visible to
 * anything that does not actually paint a page. `tests/visual/` is the lane
 * that would have caught them.
 *
 * It drives the dev server on purpose. The production build dedupes
 * dependencies by itself, so the failures only ever appear under `bun run dev`,
 * which is what every contributor runs.
 *
 * The servers below need a database. `bun run visual` creates and migrates a
 * throwaway one; see scripts/visual-audit-db.sh. Nothing here reads .env: the
 * database URL and the auth secret are supplied by that script or by CI, so a
 * run can never touch real data or a real secret.
 */

/**
 * The lane starts its own web and API pair. The ports are overridable so a
 * run does not collide with a developer's own `bun run dev`, which holds 8080
 * and 3101: Playwright refuses to start a server on a port already in use,
 * and reusing whatever is listening would point the lane at an unknown
 * database.
 */
const WEB_PORT = Number(process.env.VISUAL_WEB_PORT ?? 8080);
const API_PORT = Number(process.env.VISUAL_API_PORT ?? 3101);
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

/**
 * Widths the responsive projects re-render at. 1280 is covered by the `routes`
 * project below, which is the one that runs every case.
 */
const VIEWPORT_WIDTHS = [320, 768, 1024, 1440];

// The owner, for the specs that write rows directly; the server gets its own login.
const databaseUrl = process.env.VISUAL_DATABASE_URL;
const appDatabaseUrl = process.env.VISUAL_APP_DATABASE_URL;
const authSecret = process.env.VISUAL_AUTH_SECRET;

if (!databaseUrl || !appDatabaseUrl || !authSecret) {
  throw new Error(
    "VISUAL_DATABASE_URL, VISUAL_APP_DATABASE_URL and VISUAL_AUTH_SECRET must be set. Run `bun run visual`, " +
      "which provisions a throwaway database and a per-run secret.",
  );
}

const serverEnv = {
  DATABASE_URL: appDatabaseUrl,
  BETTER_AUTH_SECRET: authSecret,
  BETTER_AUTH_URL: `http://127.0.0.1:${API_PORT}`,
  BETTER_AUTH_TRUSTED_ORIGINS: `${WEB_URL},http://localhost:${WEB_PORT}`,
  PORT: String(API_PORT),
  EMAIL_FROM: "visual-audit@example.invalid",
  VISUAL_AUDIT: "1",
};

export default defineConfig({
  testDir: "./tests/visual",
  // Routes share one signed-in session and one seeded organisation, so they
  // run in order against a single server pair rather than racing for it.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  outputDir: "test-results/visual",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: WEB_URL,
    viewport: { width: 1280, height: 900 },
    // Screenshots are evidence for a human, not a pixel-diff gate. Baseline
    // comparison is deliberately not used: font rendering differs between a
    // contributor's machine and the CI runner, and a lane that cries wolf
    // gets switched off.
    screenshot: "on",
    trace: process.env.CI ? "retain-on-failure" : "off",
    // The seeded account signs in through the API in the setup project.
    storageState: "test-results/visual/state.json",
  },
  projects: [
    {
      name: "setup",
      testMatch: /seed\.setup\.ts/,
      // An explicit empty state, not `undefined`: undefined inherits the
      // shared `use.storageState` above, and the setup project is the one
      // that has to run before that file exists.
      use: { storageState: { cookies: [], origins: [] } },
    },
    {
      name: "routes",
      testMatch: /routes\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    /**
     * Behaviour, not paint. These specs each bootstrap their own account and
     * organisation and then write — creating locations, removing members,
     * returning stock — so they take an empty storage state rather than the
     * shared signed-in one, and they do not depend on the setup project.
     *
     * They are the committed form of the functional audit's browser checks.
     * Everything here is a defect no unit test could reach: authorisation
     * across two live sessions, a Mantine dropdown that jsdom renders
     * `display: none`, and a date filter whose bug needs a real Postgres to
     * have written a real timestamp.
     */
    {
      name: "behaviour",
      testMatch: /behaviour\/.*\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        storageState: { cookies: [], origins: [] },
        screenshot: "only-on-failure",
      },
    },
    // One project per width, running only the cases tagged @responsive. Running
    // the whole file at every width would multiply the light/dark matrix by
    // four as well, turning a lane that finishes into one nobody waits for.
    ...VIEWPORT_WIDTHS.map((width) => ({
      name: `responsive-${width}`,
      testMatch: /routes\.spec\.ts/,
      grep: /@responsive/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width, height: 900 } },
    })),
    // Writes the README's pictures into docs/screenshots/, so it exists only on
    // request: README_SCREENSHOTS=1 bun run visual --project=readme
    ...(process.env.README_SCREENSHOTS
      ? [
          {
            name: "readme",
            testMatch: /readme\.spec\.ts/,
            dependencies: ["setup"],
            use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: "bun server/index.ts",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
      env: serverEnv,
    },
    {
      // --strictPort so a port clash fails here, loudly, instead of moving the
      // dev server to 8081 where baseURL would no longer reach it.
      // WEB_URL is the IPv4 loopback, which `localhost` does not always resolve to.
      command: `bun --bun vite --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        VITE_WEB_PORT: String(WEB_PORT),
        // The browser calls /api on the web origin; this is what forwards it
        // to the API this lane started, not to whatever holds 3101.
        VITE_API_PROXY_TARGET: `http://localhost:${API_PORT}`,
      },
    },
  ],
});
