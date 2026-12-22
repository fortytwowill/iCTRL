import { test, expect } from "@playwright/test";
import { bootstrapAccount, drain, gotoApp, seedInventory, watch } from "./helpers";

/** Profile settings, the admin invitation form, and the scanner's return flow. */

test("a saved label format survives a reload", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "cf-label");
  await gotoApp(page, "/profile-settings");

  // The chosen format reached the server but the context never read it back,
  // so every reload showed the default again.
  await page.getByText("5163", { exact: false }).first().click();
  // Armed before the click: the reads below must not overtake the save.
  const saveResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/auth/profile") && response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: /^Save/i }).last().click();
  expect((await saveResponse).status(), "the save request failed").toBe(200);

  const saved = await page.evaluate(async () => {
    const me = await fetch("/api/auth/me", { credentials: "include" }).then((r) => r.json());
    return me.user?.labelFormat?.id ?? null;
  });
  expect(saved, "the server did not store the chosen format").toBe("5163");

  await gotoApp(page, "/profile-settings");
  const afterReload = await page.evaluate(async () => {
    const me = await fetch("/api/auth/me", { credentials: "include" }).then((r) => r.json());
    return me.user?.labelFormat?.id ?? null;
  });
  expect(afterReload).toBe("5163");

  drain(problems);
});

test("inviting with the default role no longer 400s", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "cf-invite");
  await gotoApp(page, "/admin/accounts");

  const email = "invitee-default@example.invalid";
  await page.getByRole("button", { name: /Invite User/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("user@example.com").fill(email);

  // Re-clicking the option already selected deselected the role and sent
  // null, which the server answered with "Role must be one of: admin, user,
  // read_only" — from a form the user had not changed.
  await dialog
    .getByRole("textbox", { name: /Initial Role/i })
    .or(dialog.locator("input[readonly]"))
    .first()
    .click();
  const option = page.getByRole("option", { name: /Read Only/i }).first();
  if (await option.isVisible().catch(() => false)) await option.click();

  await dialog.getByRole("button", { name: /Send Invitation/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(email, { exact: true }).first()).toBeVisible();

  const invitations = await page.evaluate(async () =>
    fetch("/api/invitations", { credentials: "include" }).then((response) => response.json()),
  );
  const created = (invitations as Array<{ email: string; role: string }>).find(
    (invitation) => invitation.email === email,
  );
  expect(created?.role).toBe("read_only");

  expect(JSON.stringify(drain(problems)), "the invitation still answers 400").not.toContain("400");
});

test("the return allocation no longer reports the pre-return balance", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "cf-ret");
  const { projectId } = await seedInventory(page);
  expect(projectId).toBeTruthy();

  // 80 of FST-0041 are outstanding from the seed's checkout batch.
  await gotoApp(page, "/scanner");
  await page
    .getByRole("button", { name: /Return/i })
    .first()
    .click();

  const returned = await page.evaluate(async (project) => {
    const response = await fetch("/api/inventory/return", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ item_code: "FST-0041", quantity: 30, project_id: project }),
    });
    return { status: response.status, body: (await response.text()).slice(0, 200) };
  }, projectId);
  expect(returned.status, returned.body).toBe(201);

  const after = await page.evaluate(async () =>
    fetch("/api/inventory/returns/allocations?itemCode=FST-0041", { credentials: "include" })
      .then((response) => response.json())
      .catch(() => null),
  );
  // The cap the server enforces has to match what the allocation reports, or
  // the form offers a quantity the return will refuse.
  expect(JSON.stringify(after), "the allocation still reports the pre-return 80").not.toContain(
    '"quantity":80',
  );

  drain(problems);
});
