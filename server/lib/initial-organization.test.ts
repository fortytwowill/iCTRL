// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Signing in left `activeOrganizationId` null, so every org-scoped route
 * answered 403 "No active organization" to a user who was a full member — the
 * app looked broken after a perfectly good sign-in. Only two paths ever set it:
 * creating an organisation (Better Auth does that itself) and accepting an
 * invitation (server/routes/auth.ts). A plain password or magic-link sign-in set
 * nothing, so the organisation was lost the moment the original session expired.
 */

const selectRows = vi.fn();

function chain() {
  const thenable = {
    from: () => thenable,
    where: () => thenable,
    orderBy: () => thenable,
    limit: async () => selectRows(),
  };
  return thenable;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { select: () => chain() },
}));

vi.mock("../db/schema.js", () => ({
  member: { userId: {}, organizationId: {}, createdAt: {} },
}));

const { resolveInitialOrganizationId } = await import("./initial-organization.js");

describe("resolveInitialOrganizationId", () => {
  beforeEach(() => {
    selectRows.mockReset();
  });

  it("returns the organisation of the user's membership", async () => {
    selectRows.mockResolvedValue([{ organizationId: "org-1" }]);

    expect(await resolveInitialOrganizationId("user-1")).toBe("org-1");
  });

  it("returns null for a user who belongs to no organisation", async () => {
    selectRows.mockResolvedValue([]);

    expect(await resolveInitialOrganizationId("user-1")).toBeNull();
  });

  it("returns null rather than throwing when the lookup fails", async () => {
    // This runs inside session creation: a failed lookup must not stop a
    // sign-in. The session is simply created without an active organisation,
    // which is what every session did before this hook existed.
    selectRows.mockRejectedValue(new Error("connection lost"));

    expect(await resolveInitialOrganizationId("user-1")).toBeNull();
  });
});
