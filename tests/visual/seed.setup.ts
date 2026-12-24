import { expect, test as setup, type APIRequestContext } from "@playwright/test";
import { confirmEmail } from "./behaviour/helpers";

/**
 * Signs up one throwaway account, gives it an organisation, and fills that
 * organisation with enough inventory that the list and log pages render rows
 * rather than empty states. An empty state hides most of the UI, so a visual
 * lane that never seeds is a visual lane that never looks at anything.
 *
 * The README's screenshots (docs/screenshots/) are this lane's own pictures,
 * so the data is sized to fill a 1280x900 viewport: twelve items, three
 * checkouts and every stock status.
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
  password: "Visual-audit-not-a-real-password1",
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
  await confirmEmail(ACCOUNT.email);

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

  for (const name of ["Fasteners", "Power Tools", "Safety Gear", "Electrical"]) {
    await expectOk(post(api, "/api/categories", { name }, origin));
  }

  const locationIds: Record<string, string> = {};
  for (const location of [
    { name: "Main Depot", address: "1200 Dundas St W, Toronto" },
    { name: "North Yard", address: "45 Steeles Ave E, Markham" },
    { name: "Harbour Site Trailer", address: "11 Queens Quay W, Toronto" },
  ]) {
    const created = await expectOk(post(api, "/api/locations", location, origin));
    locationIds[location.name] = ((await created.json()) as { id: string }).id;
  }

  const vendorIds: Record<string, string> = {};
  for (const name of ["Northline Supply", "Pacific Hardware"]) {
    const created = await expectOk(post(api, "/api/vendors", { name }, origin));
    vendorIds[name] = ((await created.json()) as { id: string }).id;
  }

  const projects: Array<{ project_id?: string; projectId?: string }> = [];
  for (const projectName of ["Harbourfront Retrofit", "Depot Expansion", "Transit Yard Maintenance"]) {
    const created = await expectOk(post(api, "/api/projects", { project_name: projectName }, origin));
    projects.push((await created.json()) as { project_id?: string; projectId?: string });
  }

  // unit_value is a whole number of currency units in the schema, so these
  // stay integers on purpose rather than carrying cents that would be lost.
  // restock_level never exceeds optimal_inventory: the API refuses that.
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
      vendor: "Northline Supply",
      vendor_code: "NL-88410",
      location: "Main Depot",
    },
    {
      item_code: "FST-0058",
      description: "Lock washer M10, stainless",
      category: "Fasteners",
      amount: 900,
      optimal_inventory: 1000,
      restock_level: 300,
      unit_value: 1,
      abc_curve: "C",
      vendor: "Northline Supply",
      vendor_code: "NL-88522",
      location: "Main Depot",
    },
    {
      item_code: "FST-0112",
      description: "Anchor bolt 12x100, galvanized",
      category: "Fasteners",
      amount: 150,
      optimal_inventory: 200,
      restock_level: 80,
      unit_value: 3,
      abc_curve: "B",
      vendor: "Pacific Hardware",
      vendor_code: "PH-2207",
      location: "North Yard",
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
      vendor: "Pacific Hardware",
      vendor_code: "PH-5113",
      location: "Main Depot",
    },
    {
      item_code: "PWR-0127",
      description: "Rotary hammer drill, SDS-plus",
      category: "Power Tools",
      amount: 4,
      optimal_inventory: 6,
      restock_level: 2,
      unit_value: 412,
      abc_curve: "A",
      vendor: "Pacific Hardware",
      vendor_code: "PH-5127",
      location: "Main Depot",
    },
    {
      item_code: "PWR-0140",
      description: "Angle grinder, 125 mm",
      category: "Power Tools",
      amount: 9,
      optimal_inventory: 10,
      restock_level: 4,
      unit_value: 135,
      abc_curve: "B",
      vendor: "Pacific Hardware",
      vendor_code: "PH-5140",
      location: "North Yard",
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
      vendor: "Northline Supply",
      vendor_code: "NL-30007",
      location: "Main Depot",
    },
    {
      item_code: "SAF-0015",
      description: "Hard hat, vented, white",
      category: "Safety Gear",
      amount: 35,
      optimal_inventory: 40,
      restock_level: 15,
      unit_value: 24,
      abc_curve: "B",
      vendor: "Northline Supply",
      vendor_code: "NL-30015",
      location: "North Yard",
    },
    {
      item_code: "SAF-0022",
      description: "Safety glasses, clear, anti-fog",
      category: "Safety Gear",
      amount: 18,
      optimal_inventory: 100,
      restock_level: 40,
      unit_value: 6,
      abc_curve: "C",
      vendor: "Northline Supply",
      vendor_code: "NL-30022",
      location: "Main Depot",
    },
    {
      item_code: "ELC-0009",
      description: "Extension cord 15 m, 12 AWG",
      category: "Electrical",
      amount: 22,
      optimal_inventory: 25,
      restock_level: 10,
      unit_value: 47,
      abc_curve: "B",
      vendor: "Pacific Hardware",
      vendor_code: "PH-7009",
      location: "North Yard",
    },
    {
      item_code: "ELC-0031",
      description: "LED work light, 5000 lm",
      category: "Electrical",
      amount: 14,
      optimal_inventory: 12,
      restock_level: 5,
      unit_value: 96,
      abc_curve: "A",
      vendor: "Pacific Hardware",
      vendor_code: "PH-7031",
      location: "Main Depot",
    },
    {
      item_code: "ELC-0044",
      description: "Cable ties 300 mm, pack of 100",
      category: "Electrical",
      amount: 30,
      optimal_inventory: 60,
      restock_level: 20,
      unit_value: 9,
      abc_curve: "C",
      vendor: "Northline Supply",
      vendor_code: "NL-41044",
      location: "North Yard",
    },
  ];

  for (const { vendor, location, ...item } of items) {
    await expectOk(
      post(
        api,
        "/api/inventory/items",
        { ...item, vendor_id: vendorIds[vendor], location_id: locationIds[location] },
        origin,
      ),
    );
  }

  // Three checkouts, one per project, so the output log fills a screen and the
  // dashboard shows every stock status at once: overstock (FST-0041,
  // ELC-0031), low (SAF-0007, SAF-0022, ELC-0044), out (PWR-0127) and in stock
  // for the rest. That is where most of the badge and status styling lives.
  const checkouts = [
    [
      { item_code: "FST-0041", quantity: 80 },
      { item_code: "SAF-0007", quantity: 57 },
      { item_code: "PWR-0113", quantity: 2 },
    ],
    [
      { item_code: "FST-0112", quantity: 40 },
      { item_code: "PWR-0127", quantity: 4 },
      { item_code: "ELC-0009", quantity: 6 },
      { item_code: "SAF-0015", quantity: 10 },
    ],
    [
      { item_code: "FST-0058", quantity: 250 },
      { item_code: "ELC-0044", quantity: 20 },
      { item_code: "PWR-0140", quantity: 1 },
    ],
  ];
  for (const [index, lines] of checkouts.entries()) {
    const projectId = projects[index]?.project_id ?? projects[index]?.projectId;
    if (!projectId) continue;
    await expectOk(
      post(api, "/api/inventory/checkout-batch", { project_id: projectId, items: lines }, origin),
    );
  }
}

async function expectOk(pending: ReturnType<APIRequestContext["post"]>) {
  const response = await pending;
  expect(response.ok(), `${response.url()} -> ${response.status()}: ${await response.text()}`).toBe(true);
  return response;
}
