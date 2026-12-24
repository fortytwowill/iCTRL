// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `requireOrg` used to check only that the session carried an
 * `activeOrganizationId`. Removing a member deletes their `member` row but
 * leaves that id in their still-valid session, so every org-scoped READ route
 * continued to answer them in full: the inventory, the transaction logs, the
 * locations, the categories, the vendors, the projects, the settings and the
 * member list with every colleague's name and email address. Only writes
 * refused, because `requireOrgWrite` re-reads the membership and `requireOrg`
 * did not.
 *
 * `requireOrg` is the single choke point every org-scoped route already mounts,
 * so the membership check belongs here rather than in a new guard that nine
 * routers would each have to remember to add.
 */

const selectRows = vi.fn();

function chain() {
  const thenable = {
    from: () => thenable,
    where: () => thenable,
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
  member: { userId: {}, organizationId: {}, role: {} },
}));

// auth-middleware imports the better-auth instance, which reads
// BETTER_AUTH_SECRET at module load. requireOrg never touches it.
vi.mock("../src/auth/index.js", () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const { requireOrg } = await import("./auth-middleware.js");

function fakeExchange(organizationId: string | undefined) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  const next = vi.fn();
  const req = { userId: "user-1", organizationId } as Record<string, unknown>;
  return { req, res, next };
}

/**
 * The organisation id is always explicit: `undefined` is one of the cases
 * under test, and a default parameter would swallow it.
 */
async function run(organizationId: string | undefined) {
  const { req, res, next } = fakeExchange(organizationId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await requireOrg(req as any, res as any, next);
  return { req, res, next };
}

describe("requireOrg", () => {
  beforeEach(() => {
    selectRows.mockReset();
  });

  it("refuses a session with no active organisation without querying", async () => {
    const { res, next } = await run(undefined);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
    expect(selectRows).not.toHaveBeenCalled();
  });

  it("refuses a caller whose membership row is gone", async () => {
    // The removed-member case: the session still names the organisation.
    selectRows.mockResolvedValue([]);

    const { res, next } = await run("org-1");

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("does not reveal that the organisation exists to a removed member", async () => {
    selectRows.mockResolvedValue([]);

    const { res } = await run("org-1");

    // Same wording as the no-active-organisation refusal: a removed member
    // learns nothing about the organisation they were removed from.
    expect(res.body).toEqual({ error: "No active organization" });
    expect(JSON.stringify(res.body)).not.toContain("org-1");
  });

  it.each(["read_only", "user", "admin", "owner", "master_admin"])(
    "admits a member whose role is %j and publishes the role",
    async (role) => {
      selectRows.mockResolvedValue([{ role }]);

      const { req, res, next } = await run("org-1");

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(0);
      expect(req.orgRole).toBe(role);
    },
  );

  it("fails closed when the membership lookup throws", async () => {
    selectRows.mockRejectedValue(new Error("connection lost"));

    const { res, next } = await run("org-1");

    expect(res.statusCode).toBe(500);
    expect(next).not.toHaveBeenCalled();
  });
});
