// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";
import type * as PublicHttp from "../lib/public-http.js";

/**
 * Error reporting (Sentry) is configured per organisation: one stored DSN, read by every
 * member (their browser reports with it) and written by the master admin only. The key is
 * protected from the generic settings endpoints, and a server failure reaches the
 * organisation's Sentry project scrubbed, and nothing without a DSN.
 */

const rows: { key: string; value: string }[] = [];
const upserted: [string, unknown][] = [];
const envelopes: { url: string; body: string }[] = [];
let masterAdmin = true;
let failSelect: Error | null = null;
let sentryServer: Server | undefined;
let sentryPort = 0;

const GOOD = "https://publickey@o0.ingest.sentry.io/1";
const standIn = () => `http://testkey@127.0.0.1:${sentryPort}/1`;

function selectChain() {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => {
      if (failSelect) throw failSelect;
      return rows;
    },
    then: (resolve: (v: unknown) => void) => resolve(rows),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  db: {
    select: () => selectChain(),
    insert: () => ({
      values: (v: { key: string; value: string }) => ({
        onConflictDoUpdate: async () => {
          upserted.push([v.key, JSON.parse(v.value)]);
        },
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  settings: { key: "key", value: "value", organizationId: "organization_id" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "admin-user";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../lib/org-role-guards.js", () => ({
  requireOrgAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireOrgMasterAdmin: (
    _req: unknown,
    res: { status: (n: number) => { json: (b: unknown) => void } },
    next: () => void,
  ) => {
    if (masterAdmin) next();
    else res.status(403).json({ error: "Forbidden" });
  },
}));

// The real sender, watched: a refused connection leaves no other trace to wait for.
vi.mock("../lib/public-http.js", async (importOriginal) => {
  const real = await importOriginal<typeof PublicHttp>();
  return { ...real, post: vi.fn(real.post) };
});

/** Stands in for Sentry: records every envelope it is sent. */
async function startSentry() {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      envelopes.push({ url: req.url ?? "", body });
      res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  sentryServer = server;
  sentryPort = (server.address() as AddressInfo).port;
}

/** Closes the stand-in and clears it, so afterEach does not close it twice. */
async function closeSentry() {
  if (!sentryServer) return;
  await new Promise<void>((resolve) => sentryServer!.close(() => resolve()));
  sentryServer = undefined;
}

function storeSentryDsn(dsn: string) {
  rows.push({ key: "sentry", value: JSON.stringify({ dsn }) });
}

async function startServer() {
  const { default: settingsRouter } = await import("./settings.js");
  const app = express();
  app.use(express.json());
  app.use("/api/settings", settingsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("the error reporting settings", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    envelopes.length = 0;
    masterAdmin = true;
    failSelect = null;
    // The stand-in runs on this machine, which needs the operator's permission.
    vi.stubEnv("SENTRY_ALLOW_PRIVATE_HOSTS", "true");
    await startSentry();
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
    await closeSentry();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const url = (path: string) => `http://127.0.0.1:${port}/api/settings${path}`;
  const send = (path: string, method: string, body: unknown) =>
    fetch(url(path), {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("saves a usable DSN", async () => {
    const response = await send("/sentry", "PUT", { dsn: GOOD });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ dsn: GOOD });
    expect(upserted).toEqual([["sentry", { dsn: GOOD }]]);
  });

  it.each([{ dsn: "not a dsn" }, { dsn: "https://publickey:secret@sentry.example/1" }, { dsn: 123 }, {}])(
    "refuses the unusable body %j",
    async (body) => {
      const response = await send("/sentry", "PUT", body);

      expect(response.status).toBe(400);
      expect(upserted).toEqual([]);
    },
  );

  it("an empty DSN turns reporting off", async () => {
    const response = await send("/sentry", "PUT", { dsn: "" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["sentry", { dsn: "" }]]);
  });

  it("reads a stored DSN back", async () => {
    storeSentryDsn(GOOD);
    expect(await (await fetch(url("/sentry"))).json()).toEqual({ dsn: GOOD });
  });

  it("reads an unusable stored value as off", async () => {
    storeSentryDsn("nonsense");
    expect(await (await fetch(url("/sentry"))).json()).toEqual({ dsn: "" });
  });

  it("reads nothing stored as off", async () => {
    expect(await (await fetch(url("/sentry"))).json()).toEqual({ dsn: "" });
  });

  it("lets a member read but not write", async () => {
    storeSentryDsn(GOOD);
    masterAdmin = false;

    expect((await (await fetch(url("/sentry"))).json()).dsn).toBe(GOOD);
    expect((await send("/sentry", "PUT", { dsn: standIn() })).status).toBe(403);
    expect(upserted).toEqual([]);
  });

  it("keeps the key away from the generic endpoints", async () => {
    storeSentryDsn(GOOD);

    const body = await (await fetch(url(""))).json();
    expect(body).not.toHaveProperty("sentry");

    expect((await send("", "PUT", { sentry: { dsn: GOOD } })).status).toBe(403);
    expect(upserted).toEqual([]);
  });

  it("reports a server failure to Sentry, scrubbed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await send("/sentry", "PUT", { dsn: standIn() });
    failSelect = new Error("marker-alpha for jane@example.com at +15551234567");

    expect((await fetch(url("/sentry"))).status).toBe(500);
    await vi.waitFor(() => expect(envelopes).toHaveLength(1), { timeout: 10_000 });

    const [{ url: path, body }] = envelopes;
    expect(path).toMatch(/^\/api\/1\/envelope\//);
    expect(body).toContain("marker-alpha");
    expect(body).toContain("[email]");
    expect(body).toContain("[number]");
    expect(body).toContain("GET /api/settings/sentry failed");
    expect(body).not.toContain("jane@example.com");
    expect(body).not.toContain("+15551234567");
  }, 15_000);

  it("sends nothing while the organisation has no DSN", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failSelect = new Error("marker-alpha");
    expect((await fetch(url("/sentry"))).status).toBe(500);
    // Real settle wait on purpose: asserts an absence (no envelope arrives), which has no
    // event to await; this test drives real HTTP against a real stand-in server.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(envelopes).toEqual([]);

    await send("/sentry", "PUT", { dsn: standIn() });
    failSelect = new Error("marker-bravo");
    expect((await fetch(url("/sentry"))).status).toBe(500);
    await vi.waitFor(() => expect(envelopes).toHaveLength(1), { timeout: 10_000 });

    expect(envelopes[0].body).toContain("marker-bravo");
    expect(envelopes[0].body).not.toContain("marker-alpha");
  }, 15_000);

  it("survives a Sentry host that refuses the connection", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const deadPort = sentryPort;
    await closeSentry(); // the port now refuses connections
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const { post } = await import("../lib/public-http.js");
    vi.mocked(post).mockClear();
    try {
      await send("/sentry", "PUT", { dsn: `http://testkey@127.0.0.1:${deadPort}/1` });
      failSelect = new Error("marker-charlie");
      expect((await fetch(url("/sentry"))).status).toBe(500);

      await vi.waitFor(() => expect(post).toHaveBeenCalled(), { timeout: 10_000 });
      await expect(vi.mocked(post).mock.results[0].value).rejects.toBeDefined();
      // Real settle wait on purpose: gives the transport's catch handler a tick to run so
      // an unhandledRejection would surface; the rejection itself was awaited above.
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(unhandled).not.toHaveBeenCalled();
      failSelect = null;
      expect((await fetch(url("/sentry"))).status).toBe(200);
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  }, 15_000);

  it("refuses to save a DSN on this machine or network unless the operator allows it", async () => {
    vi.stubEnv("SENTRY_ALLOW_PRIVATE_HOSTS", "");

    for (const dsn of [standIn(), "http://key@localhost:9000/1", "http://key@192.168.1.5/1"]) {
      const response = await send("/sentry", "PUT", { dsn });
      expect(response.status, dsn).toBe(400);
      expect((await response.json()).error).toContain("SENTRY_ALLOW_PRIVATE_HOSTS");
    }
    expect(upserted).toEqual([]);
  });

  it("sends nothing to an internal DSN that was stored earlier", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("SENTRY_ALLOW_PRIVATE_HOSTS", "");
    storeSentryDsn(standIn());
    await fetch(url("/sentry")); // the server learns the stored DSN
    failSelect = new Error("marker-delta");

    expect((await fetch(url("/sentry"))).status).toBe(500);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("not sent")), {
      timeout: 10_000,
    });
    expect(envelopes).toEqual([]);
  }, 15_000);
});
