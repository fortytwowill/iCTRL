// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createServer, type Server } from "node:http";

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
    const s = app.listen(0, () => resolve(s));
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
    await startSentry();
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
    await closeSentry();
    vi.restoreAllMocks();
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
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      await send("/sentry", "PUT", { dsn: `http://testkey@127.0.0.1:${deadPort}/1` });
      failSelect = new Error("marker-charlie");
      expect((await fetch(url("/sentry"))).status).toBe(500);

      // Returns the index, not the promise: vi.waitFor would treat a rejected promise as "try again".
      const index = await vi.waitFor(
        () => {
          const found = fetchSpy.mock.calls.findIndex(([target]) =>
            String(target).includes("/api/1/envelope/"),
          );
          expect(found).toBeGreaterThanOrEqual(0);
          return found;
        },
        { timeout: 10_000 },
      );
      await expect(fetchSpy.mock.results[index].value).rejects.toBeDefined();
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
});
