import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * Shared bootstrap for the behaviour lane.
 *
 * `routes.spec.ts` asks one question — does this route paint? — against the
 * single signed-in organisation that `seed.setup.ts` leaves behind. The specs
 * in this directory ask whether a specific defect is still fixed, and most of
 * them write: they create locations, remove members, return stock and delete
 * rows. Sharing one organisation between them would make each run depend on
 * the order the previous one left things in.
 *
 * So every test here bootstraps its own account and its own organisation. The
 * API is organisation-scoped throughout, which makes that a server-side
 * sandbox: no spec can see or corrupt another spec's rows, and a failure is
 * always about the behaviour under test.
 *
 * These were written as throwaway audit scripts in a session scratchpad and
 * are committed here because the defects they pin are exactly the ones no
 * unit test could reach: authorisation across two live sessions, a Mantine
 * dropdown that jsdom renders `display: none`, and a date filter whose bug
 * only exists once a real Postgres has written a real timestamp.
 */

export type Problem = { kind: string; detail: string };

/** Console noise that is not this application's doing. */
const IGNORED = [
  /React Router Future Flag Warning/i,
  /Scanner error: Error getting userMedia/i,
  /404 Error: User attempted to access non-existent route/i,
  /Download the React DevTools/i,
];

/**
 * Collects console errors, uncaught exceptions and failed responses. A spec
 * asserts on what it drains; one that does not care still has to drain, or
 * the next assertion inherits the noise.
 */
export function watch(page: Page): Problem[] {
  const problems: Problem[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (IGNORED.some((pattern) => pattern.test(text))) return;
    problems.push({ kind: "console.error", detail: text });
  });
  page.on("pageerror", (error) => problems.push({ kind: "uncaught", detail: error.message }));
  page.on("response", (response) => {
    if (response.status() >= 400) {
      problems.push({
        kind: `http ${response.status()}`,
        detail: `${response.request().method()} ${response.url()}`,
      });
    }
  });
  return problems;
}

/** Drain and clear, so each assertion sees only the problems since the last one. */
export function drain(problems: Problem[]): Problem[] {
  return problems.splice(0, problems.length);
}

/**
 * Drops the problems a spec provoked on purpose. A refused request shows up
 * twice — once as the watched response, once as the browser's own
 * "Failed to load resource" console error — so both fields are matched.
 */
export function withoutStatus(problems: Problem[], status: number): Problem[] {
  const code = String(status);
  return problems.filter((problem) => !`${problem.kind} ${problem.detail}`.includes(code));
}

export type Account = {
  email: string;
  password: string;
  name: string;
  orgName: string;
  orgId: string;
};

/** Sign-up ends at a mailed link; the lanes have no mailbox, so confirm in the database. */
export async function confirmEmail(email: string) {
  const sql = postgres(process.env.VISUAL_DATABASE_URL!, { max: 1 });
  try {
    await sql`update "user" set email_verified = true where email = ${email}`;
  } finally {
    await sql.end();
  }
}

/**
 * Signs up through the HTTP API rather than the form: the form's own
 * behaviour is under test in the unit suite, and driving it here would make
 * every spec in this directory fail whenever the login page changed.
 *
 * The password satisfies the server's policy (ten characters, with upper and
 * lower case and a digit; server/lib/password-policy.ts). With `signUpOnly`
 * the account is left without an organisation, which is what the invitation
 * specs need.
 */
export async function bootstrapAccount(
  page: Page,
  tag: string,
  options: { signUpOnly?: boolean } = {},
): Promise<Account> {
  const stamp = `${tag}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
  const account: Account = {
    email: `${stamp}@example.invalid`,
    password: "Audit-not-a-real-password1",
    name: `Audit ${tag}`,
    orgName: `Depot ${tag}`,
    orgId: "",
  };

  await page.goto("/login", { waitUntil: "domcontentloaded" });

  const signedUp = await page.evaluate(async (acc) => {
    const post = (path: string, body: unknown) =>
      fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

    const signUp = await post("/api/auth/sign-up/email", {
      email: acc.email,
      password: acc.password,
      name: acc.name,
    });
    if (!signUp.ok && signUp.status !== 400 && signUp.status !== 422) {
      return { error: `sign-up ${signUp.status}: ${await signUp.text()}` };
    }

    return { error: "" };
  }, account);

  expect(signedUp.error, "bootstrap could not sign the account up").toBe("");
  await confirmEmail(account.email);

  const signedIn = await page.evaluate(async (acc) => {
    const post = (path: string, body: unknown) =>
      fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

    const signIn = await post("/api/auth/sign-in/email", {
      email: acc.email,
      password: acc.password,
    });
    if (!signIn.ok) return { error: `sign-in ${signIn.status}: ${await signIn.text()}` };

    return { error: "" };
  }, account);

  expect(signedIn.error, "bootstrap could not sign the account in").toBe("");
  if (options.signUpOnly) return account;

  const organisation = await page.evaluate(async (acc) => {
    const post = (path: string, body: unknown) =>
      fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

    const slug = `${acc.orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
    const created = await post("/api/auth/organization/create", { name: acc.orgName, slug });
    if (!created.ok) return { error: `org create ${created.status}: ${await created.text()}`, id: "" };

    const list = await fetch("/api/auth/organization/list", { credentials: "include" }).then((r) => r.json());
    const id = Array.isArray(list) ? (list[0]?.id as string | undefined) : undefined;
    if (!id) return { error: "no organisation after create", id: "" };

    const active = await post("/api/auth/organization/set-active", { organizationId: id });
    if (!active.ok) return { error: `set-active ${active.status}: ${await active.text()}`, id: "" };

    // Without an active organisation every org-scoped route answers 403 and
    // each page renders an empty state over a failing API.
    const me = await fetch("/api/auth/me", { credentials: "include" }).then((r) => r.json());
    if (me.organization?.id !== id) {
      return { error: `me.organization is ${me.organization?.id}, expected ${id}`, id: "" };
    }

    return { error: "", id };
  }, account);

  expect(organisation.error, "bootstrap could not create an organisation").toBe("");
  account.orgId = organisation.id;
  return account;
}

/**
 * Reference data and inventory, so pages render rows rather than empty
 * states. `LOW-0001` is deliberately below its restock level: the low-stock
 * banner and the stock filter both need something to catch.
 */
export async function seedInventory(page: Page): Promise<{ projectId?: string }> {
  const result = await page.evaluate(async () => {
    const post = (path: string, body: unknown) =>
      fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

    const failures: string[] = [];
    const check = async (label: string, response: Response) => {
      if (!response.ok) failures.push(`${label} -> ${response.status}: ${await response.clone().text()}`);
      return response;
    };

    for (const name of ["Fasteners", "Power Tools", "Safety Gear"]) {
      await check(`category ${name}`, await post("/api/categories", { name }));
    }
    for (const location of [
      { name: "Main Depot", address: "1200 Dundas St W, Toronto" },
      { name: "North Yard", address: "45 Steeles Ave E, Markham" },
    ]) {
      await check(`location ${location.name}`, await post("/api/locations", location));
    }
    for (const name of ["Northline Supply", "Pacific Hardware"]) {
      await check(`vendor ${name}`, await post("/api/vendors", { name }));
    }

    const projects: Array<Record<string, unknown>> = [];
    for (const project_name of ["Harbourfront Retrofit", "Depot Expansion"]) {
      const created = await check(`project ${project_name}`, await post("/api/projects", { project_name }));
      if (created.ok) projects.push(await created.json());
    }

    // unit_value is a whole number of currency units in the schema, so these
    // stay integers rather than carrying cents that would be lost.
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
      {
        item_code: "LOW-0001",
        description: "Low stock probe item",
        category: "Fasteners",
        amount: 2,
        optimal_inventory: 50,
        restock_level: 20,
        unit_value: 5,
        abc_curve: "C",
      },
    ];
    for (const item of items) {
      await check(`item ${item.item_code}`, await post("/api/inventory/items", item));
    }

    const projectId = (projects[0]?.project_id ?? projects[0]?.projectId) as string | undefined;
    if (projectId) {
      await check(
        "checkout-batch",
        await post("/api/inventory/checkout-batch", {
          project_id: projectId,
          items: [
            { item_code: "FST-0041", quantity: 80 },
            { item_code: "SAF-0007", quantity: 57 },
          ],
        }),
      );
    }

    return { failures, projectId };
  });

  expect(result.failures, "the seed could not write its fixtures").toEqual([]);
  return { projectId: result.projectId };
}

/** Navigates and lets the query client settle. */
export async function gotoApp(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => {});
}

/** Every org-scoped read a signed-in member performs on a normal page load. */
export const ORG_SCOPED_READS = [
  "/api/inventory",
  "/api/inventory/logs",
  "/api/locations",
  "/api/categories",
  "/api/vendors",
  "/api/projects",
  "/api/settings",
  "/api/settings/sentry",
  "/api/users",
] as const;

export type Probe = { path: string; status: number; body: string };

export async function probeAll(page: Page, paths: readonly string[]): Promise<Probe[]> {
  return page.evaluate(
    async (list) => {
      const out: Array<{ path: string; status: number; body: string }> = [];
      for (const path of list) {
        const response = await fetch(path, { credentials: "include" });
        out.push({ path, status: response.status, body: (await response.text()).slice(0, 200) });
      }
      return out;
    },
    [...paths],
  );
}
