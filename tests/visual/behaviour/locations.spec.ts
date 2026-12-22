import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, seedInventory, watch, withoutStatus } from "./helpers";

/**
 * The Locations page and the route behind it.
 *
 * Deleting a location that inventory still points at used to answer 200:
 * `items.location_id` is `ON DELETE SET NULL`, so the referencing items
 * silently lost their location and every past movement for them started
 * reporting none, with the modal saying only "This action cannot be undone".
 */

test("a location still assigned to inventory cannot be deleted, and the UI says why", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "locdel");
  await seedInventory(page);

  const setup = await page.evaluate(async () => {
    const locations = await fetch("/api/locations", { credentials: "include" }).then((r) => r.json());
    const depot = (locations as Array<{ id: string; name: string }>).find(
      (location) => location.name === "Main Depot",
    );
    const assigned = await fetch("/api/inventory/items/FST-0041", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ location_id: depot?.id }),
    });
    return { depotId: depot?.id, assignStatus: assigned.status };
  });
  expect(setup.assignStatus).toBe(200);

  const refused = await page.evaluate(async (id) => {
    const response = await fetch(`/api/locations/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    return { status: response.status, body: await response.text() };
  }, setup.depotId);

  expect(refused.status).toBe(409);
  // The refusal has to name what is in the way, or the user cannot act on it.
  expect(refused.body).toContain("FST-0041");

  const item = await page.evaluate(async () =>
    fetch("/api/inventory/items/FST-0041", { credentials: "include" }).then((r) => r.json()),
  );
  expect(item.location_id, "the item lost its location on the way to the refusal").toBe(setup.depotId);

  await gotoApp(page, "/locations");
  const row = page.getByText("Main Depot").first();
  await expect(row).toBeVisible();
  await row.locator("xpath=ancestor::tr").getByRole("button").last().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Delete/i }).click();

  const toast = page.getByText(/still assigned to/i).first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
  expect(await toast.innerText()).toContain("FST-0041");

  // The 409 is the point of the test, so it is not a problem to report.
  expect(withoutStatus(drain(problems), 409)).toEqual([]);
});

test("a location nothing references still deletes", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "locdel-ok");
  await seedInventory(page);

  const result = await page.evaluate(async () => {
    const created = await fetch("/api/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: "Spare Bay", address: "" }),
    }).then((response) => response.json());
    const deleted = await fetch(`/api/locations/${created.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    return { status: deleted.status, body: await deleted.text() };
  });

  expect(result.status, result.body).toBe(200);
  drain(problems);
});

test("the create form's Active switch is honoured", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "loc-active");
  await seedInventory(page);
  await gotoApp(page, "/locations");

  await page.getByRole("button", { name: /Add Location/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Name/i).fill("Inactive Yard");

  // The switch ships on. Turning it off is the case whose value was dropped
  // on the way to the API, so every location was created active.
  const active = dialog.getByRole("switch");
  await expect(active).toBeChecked();
  await active.click({ force: true });
  await expect(active).not.toBeChecked();
  // The dialog closes before the save finishes, so wait for the save itself.
  const saveResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/locations") && response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: /^(Create|Save)/i }).click();
  expect((await saveResponse).status(), "the save request failed").toBe(201);
  await expect(dialog).toBeHidden();

  const stored = await page.evaluate(async () => {
    const rows = await fetch("/api/locations", { credentials: "include" }).then((r) => r.json());
    return (rows as Array<{ name: string; is_active: boolean }>).find(
      (location) => location.name === "Inactive Yard",
    );
  });
  expect(stored?.is_active, "the Active switch was discarded").toBe(false);
  await expect(page.getByText("Inactive Yard")).toBeVisible();

  drain(problems);
});

test("a duplicate location name is refused", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "loc-dup");
  await seedInventory(page);

  // Two locations with the same name are indistinguishable everywhere they
  // are shown: the dashboard filter, the item's location and the log all
  // display `locations.name` and nothing else.
  const attempts = await page.evaluate(async () => {
    const create = (name: string) =>
      fetch("/api/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name }),
      });

    const exact = await create("Main Depot");
    const differentCase = await create("main depot");
    return {
      exact: { status: exact.status, body: await exact.text() },
      differentCase: { status: differentCase.status, body: await differentCase.text() },
    };
  });

  expect(attempts.exact.status, attempts.exact.body).toBe(409);
  // Case-insensitively: "Warehouse" and "warehouse" read as the same place.
  expect(attempts.differentCase.status, attempts.differentCase.body).toBe(409);

  expect(withoutStatus(drain(problems), 409)).toEqual([]);
});
