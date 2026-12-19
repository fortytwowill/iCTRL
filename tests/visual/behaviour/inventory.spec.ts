import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, watch } from "./helpers";

/**
 * Writes that race each other or rewrite the ledger. Each needs a real
 * Postgres: the duplicate refusals come from the database's own unique
 * indexes, and the balance a moved checkout protects is computed in SQL.
 */

test("simultaneous creates of one item code answer one 201 and 409 for the rest", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "race-create");

  const result = await page.evaluate(async () => {
    const create = () =>
      fetch("/api/inventory/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ item_code: "RACE-0001", description: "Race probe", amount: 5 }),
      }).then((response) => response.status);
    const statuses = await Promise.all(Array.from({ length: 6 }, create));
    const item = await fetch("/api/inventory/items/RACE-0001", { credentials: "include" }).then((r) =>
      r.json(),
    );
    return { statuses, amount: item.amount as number };
  });

  // A pre-check passed for every racing request, so all but the first used to
  // die on the unique index as 500s.
  expect(result.statuses.filter((status) => status === 201)).toHaveLength(1);
  expect(result.statuses.filter((status) => status === 409)).toHaveLength(5);
  expect(result.amount).toBe(5);
  drain(problems);
});

test("duplicate category and location names answer 409, never 500", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "dup-names");

  const result = await page.evaluate(async () => {
    const post = (path: string, body: unknown) =>
      fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      }).then((response) => response.status);
    const categories = [
      await post("/api/categories", { name: "Dup Category" }),
      await post("/api/categories", { name: "Dup Category" }),
    ];
    const locations = await Promise.all(
      Array.from({ length: 6 }, () => post("/api/locations", { name: "Dup Yard" })),
    );
    return { categories, locations };
  });

  // Categories had no duplicate check at all, so even one at a time was a 500.
  expect(result.categories).toEqual([201, 409]);
  expect(result.locations.filter((status) => status === 201)).toHaveLength(1);
  expect(result.locations.filter((status) => status === 409)).toHaveLength(5);
  drain(problems);
});

test("a checkout moved after its units came back is refused, so they cannot be returned twice", async ({
  page,
}) => {
  const problems = watch(page);
  await bootstrapAccount(page, "move-guard");

  const result = await page.evaluate(async () => {
    const send = (method: string, path: string, body?: unknown) =>
      fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const checkoutLogs = async (): Promise<Array<{ id: string; quantity: number }>> =>
      send("GET", "/api/inventory/logs?itemCode=MOVE-0001&entryType=checkout").then((r) => r.json());

    const a = (await send("POST", "/api/projects", { project_name: "Move Probe A" }).then((r) => r.json()))
      .project_id as string;
    const b = (await send("POST", "/api/projects", { project_name: "Move Probe B" }).then((r) => r.json()))
      .project_id as string;
    await send("POST", "/api/inventory/items", {
      item_code: "MOVE-0001",
      description: "Move probe",
      amount: 10,
    });
    await send("POST", "/api/inventory/checkout-batch", {
      project_id: a,
      items: [{ item_code: "MOVE-0001", quantity: 5 }],
    });
    await send("POST", "/api/inventory/return", { item_code: "MOVE-0001", quantity: 5, project_id: a });

    const returnedCheckout = (await checkoutLogs()).find((log) => log.quantity === 5)!;
    const moved = await send("PATCH", `/api/inventory/logs/${returnedCheckout.id}`, { project_id: b });
    const movedBody = (await moved.json()) as { error?: string };
    const secondReturn = await send("POST", "/api/inventory/return", {
      item_code: "MOVE-0001",
      quantity: 5,
      project_id: b,
    });
    const item = await send("GET", "/api/inventory/items/MOVE-0001").then((r) => r.json());

    // Nothing has come back from this checkout, so moving it stays allowed.
    await send("POST", "/api/inventory/checkout-batch", {
      project_id: a,
      items: [{ item_code: "MOVE-0001", quantity: 3 }],
    });
    const openCheckout = (await checkoutLogs()).find((log) => log.quantity === 3)!;
    const openMove = await send("PATCH", `/api/inventory/logs/${openCheckout.id}`, { project_id: b });

    return {
      moved: moved.status,
      movedError: movedBody.error ?? "",
      secondReturn: secondReturn.status,
      amount: item.amount as number,
      openMove: openMove.status,
    };
  });

  expect(result.moved).toBe(409);
  expect(result.movedError).toMatch(/more of this item returned than checked out/);
  // Before the guard: 201, and stock rose to 15 from a single checkout of 5.
  expect(result.secondReturn).toBe(400);
  expect(result.amount).toBe(10);
  expect(result.openMove).toBe(200);
  drain(problems);
});
