import { expect, test as setup, type APIRequestContext } from "@playwright/test";

/**
 * Signs up one throwaway account, gives it an organisation, and fills that
 * organisation with enough inventory that the list and log pages render rows
 * rather than empty states. An empty state hides most of the UI, so a visual
 * lane that never seeds is a visual lane that never looks at anything.
 *
 * Everything goes through the product's own HTTP API rather than SQL, so the
 * seed exercises the same write paths a user would and cannot drift from the
 * schema the way a hand-written INSERT can. That is not incidental: the run
 * that prompted this lane found two columns present in server/db/schema.ts
 * and absent from the committed migration, and an API-driven seed is what
 * surfaces that class of gap.
 */

const ACCOUNT = {
  email: "visual-audit@example.invalid",
  password: "visual-audit-not-a-real-password",
  name: "Visual Audit",
};

export const STATE_PATH = "test-results/visual/state.json";

/**
 * better-auth refuses a state-changing request whose Origin is missing or
 * untrusted ("MISSING_OR_NULL_ORIGIN"). A browser always sends one; an API
 * request context does not, so the seed supplies it. It has to match an entry
 * in BETTER_AUTH_TRUSTED_ORIGINS, which playwright.config.ts sets from the
 * same base URL.
 *
 * Read from the baseURL fixture rather than written down here: the lane's
 * ports are overridable (VISUAL_WEB_PORT), and a hardcoded origin fails every
 * run on any other port with "INVALID_ORIGIN" — from the seed, before a
 * single spec gets to say anything.
 */
const FALLBACK_ORIGIN = "http://127.0.0.1:8080";

function post(api: APIRequestContext, path: string, data: unknown, origin: string) {
  return api.post(path, {
    headers: { Origin: origin, "Content-Type": "application/json" },
    data,
  });
}

setup("seed a signed-in organisation", async ({ page, baseURL }) => {
  const origin = baseURL ?? FALLBACK_ORIGIN;
  // The page's own request context is used rather than the bare `request`
  // fixture, so the session cookie lands in the storage state that the route
  // project reuses.
  await page.goto("/login");
  const api = page.request;

  const signUp = await post(api, "/api/auth/sign-up/email", ACCOUNT, origin);
  // A re-run against a database that already holds the account is fine; the
  // sign-in below is what the session actually depends on.
  expect(
    [200, 201, 400, 422].includes(signUp.status()),
    `sign-up returned ${signUp.status()}: ${await signUp.text()}`,
  ).toBe(true);

  const signIn = await post(
    api,
    "/api/auth/sign-in/email",
    { email: ACCOUNT.email, password: ACCOUNT.password },
    origin,
  );
  expect(signIn.status(), await signIn.text()).toBe(200);

  let organizations = await listOrganizations(api);
  if (organizations.length === 0) {
    const created = await post(
      api,
      "/api/auth/organization/create",
      { name: "Audit Depot", slug: `audit-depot-${Date.now()}` },
      origin,
    );
    expect(created.status(), await created.text()).toBe(200);
    organizations = await listOrganizations(api);
  }

  const organizationId = organizations[0]?.id;
  expect(organizationId, "no organisation after create").toBeTruthy();

  const active = await post(api, "/api/auth/organization/set-active", { organizationId }, origin);
  expect(active.status(), await active.text()).toBe(200);

  // Without an active organisation every org-scoped route answers 403 and the
  // pages this lane inspects render their error state instead of themselves.
  const me = await api.get("/api/auth/me").then((r) => r.json());
  expect(me.organization?.id).toBe(organizationId);

  await seedInventory(api, origin);

  await page.context().storageState({ path: STATE_PATH });
});

async function listOrganizations(api: APIRequestContext) {
  const body = await api.get("/api/auth/organization/list").then((r) => r.json());
  return Array.isArray(body) ? (body as Array<{ id: string }>) : [];
}

/** Reference data first: items and logs carry foreign keys into all of it. */
async function seedInventory(api: APIRequestContext, origin: string) {
  const existing = await api.get("/api/inventory").then((r) => r.json());
  if (Array.isArray(existing) && existing.length > 0) return;

  for (const name of ["Fasteners", "Power Tools", "Safety Gear"]) {
    await expectOk(post(api, "/api/categories", { name }, origin));
  }
  for (const location of [
    { name: "Main Depot", address: "1200 Dundas St W, Toronto" },
    { name: "North Yard", address: "45 Steeles Ave E, Markham" },
  ]) {
    await expectOk(post(api, "/api/locations", location, origin));
  }
  for (const name of ["Northline Supply", "Pacific Hardware"]) {
    await expectOk(post(api, "/api/vendors", { name }, origin));
  }

  const projects: Array<{ project_id?: string; projectId?: string }> = [];
  for (const projectName of ["Harbourfront Retrofit", "Depot Expansion"]) {
    const created = await expectOk(
      post(api, "/api/projects", { project_name: projectName }, origin),
    );
    projects.push((await created.json()) as { project_id?: string; projectId?: string });
  }

  // unit_value is a whole number of currency units in the schema, so these
  // stay integers on purpose rather than carrying cents that would be lost.
  const items = [
    {
      item_code: "FST-0041",
      description: "Hex bolt M10x60, zinc plated",
      category: "Fasteners",
      amount: 420,
      optimal_inventory: 300,
      restock_level: 120,
      unit_value: 1,
      abc_curve: "A",
    },
    {
      item_code: "PWR-0113",
      description: "Cordless impact driver, 18V",
      category: "Power Tools",
      amount: 12,
      optimal_inventory: 15,
      restock_level: 6,
      unit_value: 289,
      abc_curve: "B",
    },
    {
      item_code: "SAF-0007",
      description: "Hi-vis vest, class 2, size L",
      category: "Safety Gear",
      amount: 60,
      optimal_inventory: 40,
      restock_level: 25,
      unit_value: 18,
      abc_curve: "C",
    },
  ];

  for (const item of items) {
    await expectOk(post(api, "/api/inventory/items", item, origin));
  }

  // One checkout so the output log has rows, which is where most of the
  // badge and status styling actually lives.
  const projectId = projects[0]?.project_id ?? projects[0]?.projectId;
  if (projectId) {
    await expectOk(
      post(
        api,
        "/api/inventory/checkout-batch",
        {
          project_id: projectId,
          items: [
            { item_code: "FST-0041", quantity: 80 },
            { item_code: "SAF-0007", quantity: 57 },
          ],
        },
        origin,
      ),
    );
  }
}

async function expectOk(pending: ReturnType<APIRequestContext["post"]>) {
  const response = await pending;
  expect(
    response.ok(),
    `${response.url()} -> ${response.status()}: ${await response.text()}`,
  ).toBe(true);
  return response;
}
