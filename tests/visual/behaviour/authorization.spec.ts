import { test, expect } from "@playwright/test";
import {
  ORG_SCOPED_READS,
  bootstrapAccount,
  drain,
  gotoApp,
  probeAll,
  seedInventory,
  watch,
} from "./helpers";

/**
 * The three CRITICAL authorisation findings, reproduced in a real browser
 * across two live sessions. None of them is reachable from the unit suite:
 * each needs one session to still be open while another session changes what
 * that first session is allowed to see.
 */

test("a removed member loses every org-scoped read", async ({ browser }) => {
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  const adminProblems = watch(adminPage);

  await bootstrapAccount(adminPage, "fix-admin");
  await seedInventory(adminPage);

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberProblems = watch(memberPage);
  const invitee = await bootstrapAccount(memberPage, "fix-member", { signUpOnly: true });

  const invitation = await adminPage.evaluate(async (email) => {
    const response = await fetch("/api/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, role: "user" }),
    });
    return { status: response.status, body: await response.json() };
  }, invitee.email);
  expect(invitation.status, JSON.stringify(invitation.body)).toBe(201);

  const invitationId = invitation.body?.invitation?.id;
  expect(invitationId, "no invitation id in the response").toBeTruthy();

  const accepted = await memberPage.evaluate(async (id) => {
    const response = await fetch("/api/auth/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ invitationId: id }),
    });
    return { status: response.status, body: await response.text() };
  }, invitationId);
  expect(accepted.status, accepted.body).toBe(200);

  // Before removal the member legitimately reads the organisation — except
  // the member directory, which is administrators-only (the third finding:
  // GET /api/users had no requireOrgAdmin, so any member could enumerate the
  // organisation's people).
  const before = await probeAll(memberPage, ORG_SCOPED_READS);
  expect(before.find((probe) => probe.path === "/api/users")?.status).toBe(403);
  for (const path of ORG_SCOPED_READS.filter((probe) => probe !== "/api/users")) {
    expect(before.find((probe) => probe.path === path)?.status, path).toBe(200);
  }

  const members = await adminPage.evaluate(async () =>
    fetch("/api/users", { credentials: "include" }).then((response) => response.json()),
  );
  const target = (members as Array<{ user_id: string; email: string }>).find(
    (row) => row.email === invitee.email,
  );
  expect(target, "the invited member is not in the directory").toBeTruthy();

  const removal = await adminPage.evaluate(async (userId) => {
    const response = await fetch(`/api/users/${userId}`, {
      method: "DELETE",
      credentials: "include",
    });
    return { status: response.status, body: await response.text() };
  }, target!.user_id);
  expect(removal.status, removal.body).toBe(200);

  // The member's session is still open and still carries the organisation id:
  // removing them deletes the `member` row, not the session. requireOrg used
  // to trust that id alone, so every read above kept answering in full.
  const after = await probeAll(memberPage, ORG_SCOPED_READS);
  for (const probe of after) {
    expect(probe.status, `${probe.path} still answers a removed member`).toBe(403);
    expect(probe.body, `${probe.path} leaked data to a removed member`).not.toContain(
      "@example.invalid",
    );
  }

  // And the shell no longer names the organisation they were removed from,
  // which used to render above pages that all answered 403.
  const me = await memberPage.evaluate(async () =>
    fetch("/api/auth/me", { credentials: "include" }).then((response) => response.json()),
  );
  expect(me.organization, "the removed member is still told their ex-organisation").toBeNull();
  expect(me.membership).toBeNull();

  drain(adminProblems);
  drain(memberProblems);
  await adminContext.close();
  await memberContext.close();
});

test("the member directory and pending invitations are not readable through Better Auth", async ({
  page,
}) => {
  const problems = watch(page);
  await bootstrapAccount(page, "fix-surface");

  // auth-surface-guard blocked /organization/list-invitations but left these
  // two open, and get-full-organization returns the members *and* the pending
  // invitations, so a read_only member could read the whole directory.
  const probes = await probeAll(page, [
    "/api/auth/organization/get-full-organization",
    "/api/auth/organization/list-members",
  ]);

  for (const probe of probes) {
    expect(probe.status, probe.path).toBe(404);
    expect(probe.body, `${probe.path} still returns the directory`).not.toContain("members");
  }

  drain(problems);
});

test("no path spelling walks past the auth surface guard", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "guard-spelling");

  // The guard compares a normalised path against a fixed list, so every
  // spelling of a blocked path has to normalise onto it: a doubled slash, a
  // trailing slash, upper case, or percent-encoded characters. The encoded
  // ones are the reason the matcher decodes — `req.path` is not decoded, and
  // without it only better-auth's own router stood between a `read_only`
  // member and the member directory.
  const probes = await probeAll(page, [
    "/api/auth/organization/get-full-organization",
    "/api/auth//organization/get-full-organization",
    "/api/auth/organization//get-full-organization",
    "/api/auth/organization/get-full-organization/",
    "/api/auth/ORGANIZATION/GET-FULL-ORGANIZATION",
    "/api/auth/organization/get%2Dfull%2Dorganization",
    "/api/auth/organization/list-members",
    "/api/auth//organization/list-members",
    "/api/auth/organization/list%2Dmembers",
    "/api/auth/organization/list-invitations",
    "/api/auth//organization/list-invitations",
  ]);

  for (const probe of probes) {
    expect(probe.status, probe.path).toBe(404);
    expect(probe.body, `${probe.path} returned a member directory`).not.toContain(
      "@example.invalid",
    );
  }

  drain(problems);
});

test("the ordinary signed-in app still works end to end", async ({ page }) => {
  const problems = watch(page);
  await bootstrapAccount(page, "fix-smoke");
  await seedInventory(page);

  for (const [path, text] of [
    ["/", "Inventory Dashboard"],
    ["/locations", "Manage warehouses and storage locations"],
    ["/logs/input", "Input Logs"],
    ["/logs/output", "Output Logs"],
    ["/configurations", "ABC Curve Thresholds"],
    ["/manage", "Configure system parameters"],
    ["/profile-settings", "Profile Settings"],
    ["/admin/accounts", "User Management"],
  ] as const) {
    await gotoApp(page, path);
    await expect(page.getByText(text, { exact: false }).first(), path).toBeVisible();
  }

  // The authorisation changes tighten every org-scoped route, so the check
  // that matters most is that an ordinary member still reaches all of them.
  expect(drain(problems), "the signed-in app reported browser errors").toEqual([]);
});
