// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";

const selectRows = vi.fn();
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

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
  auth: { api: { getSession } },
}));

const { requireAuth, requireOrg } = await import("./auth-middleware.js");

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

  it("refuses a session with no active organisation", async () => {
    selectRows.mockResolvedValue([{ role: "admin" }]);

    const { res, next } = await run(undefined);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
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

describe("requireAuth", () => {
  async function signIn() {
    const { req, res, next } = fakeExchange(undefined);
    req.headers = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await requireAuth(req as any, res as any, next);
    return { req, status: res.statusCode, allowed: next.mock.calls.length === 1 };
  }

  it("refuses a request without a session", async () => {
    getSession.mockResolvedValue(null);
    expect(await signIn()).toMatchObject({ status: 401, allowed: false });
  });

  it("answers 401 when Better Auth refuses the session", async () => {
    getSession.mockRejectedValue(new APIError("UNAUTHORIZED"));
    expect(await signIn()).toMatchObject({ status: 401, allowed: false });
  });

  // A 401 makes the browser sign the person out.
  it("answers 500, not 401, when the session cannot be read", async () => {
    getSession.mockRejectedValue(new Error("connection lost"));
    expect(await signIn()).toMatchObject({ status: 500, allowed: false });
  });
});
