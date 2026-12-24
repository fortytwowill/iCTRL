// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The `read_only` organisation role was enforced only in the browser:
 * `canWrite` in src/contexts/AuthContext.tsx disabled the controls, while every
 * mutating server route was guarded by `requireAuth` + `requireOrg` alone. A
 * read-only member calling the API directly could create, edit and delete
 * inventory, ledger rows, categories, locations, vendors and projects.
 *
 * This guard is the server-side half. It re-reads the caller's membership for
 * the active organisation on every request rather than trusting anything in the
 * session, which also closes a second hole: a member removed from an
 * organisation keeps `activeOrganizationId` in their session until it is
 * re-read, so `requireOrg` alone would still let them write.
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

const { requireOrgWrite } = await import("./org-write-guard.js");

function fakeExchange() {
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
  const req = { userId: "user-1", organizationId: "org-1" };
  return { req, res, next };
}

async function run() {
  const { req, res, next } = fakeExchange();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await requireOrgWrite(req as any, res as any, next);
  return { res, next };
}

describe("requireOrgWrite", () => {
  beforeEach(() => {
    selectRows.mockReset();
  });

  it("refuses a read_only member", async () => {
    selectRows.mockResolvedValue([{ role: "read_only" }]);

    const { res, next } = await run();

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(["user", "admin", "owner", "master_admin"])("allows a member whose role is %j", async (role) => {
    selectRows.mockResolvedValue([{ role }]);

    const { res, next } = await run();

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(0);
  });

  it("refuses a member holding only the column's default role", async () => {
    selectRows.mockResolvedValue([{ role: "member" }]);

    const { res, next } = await run();

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("refuses a caller with no membership row for the active organisation", async () => {
    // A member removed from the organisation keeps activeOrganizationId in
    // their session, so this is the removed-member case, not a hypothetical.
    selectRows.mockResolvedValue([]);

    const { res, next } = await run();

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("fails closed when the membership lookup throws", async () => {
    selectRows.mockRejectedValue(new Error("connection lost"));

    const { res, next } = await run();

    expect(res.statusCode).toBe(500);
    expect(next).not.toHaveBeenCalled();
  });

  it("does not leak the role or the organisation in the refusal", async () => {
    selectRows.mockResolvedValue([{ role: "read_only" }]);

    const { res } = await run();

    expect(JSON.stringify(res.body)).not.toContain("read_only");
    expect(JSON.stringify(res.body)).not.toContain("org-1");
  });
});
