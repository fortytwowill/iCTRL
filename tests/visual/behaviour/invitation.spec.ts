import { expect, test } from "@playwright/test";
import { bootstrapAccount, gotoApp, withoutStatus, drain, watch } from "./helpers";

/**
 * Opening an invitation link must not join anything by itself. The unit tests mock the
 * API; this runs the page, the read endpoint's joins and the acceptance together.
 */
test("an invited person sees who invites them and joins only on request", async ({ browser }, testInfo) => {
  const adminContext = await browser.newContext();
  const invitedContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    const inviter = await bootstrapAccount(admin, "inviter");
    const page = await invitedContext.newPage();
    const invited = await bootstrapAccount(page, "invited", { signUpOnly: true });

    const invitationId = await admin.evaluate(async (email) => {
      const response = await fetch("/api/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role: "read_only" }),
      });
      return (await response.json()).invitation.id as string;
    }, invited.email);
    const membership = () =>
      page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).membership as { role: string } | null);

    const problems = watch(page);
    const link = `/accept-invitation?invitation=${invitationId}`;
    await gotoApp(page, link);
    await expect(
      page.getByText(`${inviter.name} (${inviter.email}) invited you to join ${inviter.orgName} as Read Only.`),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("invitation.png") });
    expect(await membership()).toBeNull();

    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByRole("heading", { name: "Create your organization" })).toBeVisible();
    expect(await membership()).toBeNull();

    await gotoApp(page, link);
    await page.getByRole("button", { name: `Join ${inviter.orgName}` }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(async () => (await membership())?.role).toBe("read_only");
    expect(withoutStatus(drain(problems), 403)).toEqual([]);

    // Somebody else learns nothing from the same link.
    const other = await admin.evaluate(async (id) => {
      const response = await fetch(`/api/auth/invitations/${id}`);
      return { status: response.status, body: await response.text() };
    }, invitationId);
    expect(other.status).toBe(404);
    expect(other.body).not.toContain(inviter.orgName);
  } finally {
    await adminContext.close();
    await invitedContext.close();
  }
});
