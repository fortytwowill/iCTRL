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
let organizationId = "org-1";
let failSelect: Error | null = null;
/** Holds an answer back after the database has read it. */
let readDelay: Promise<void> | undefined;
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
      const found = [...rows];
      await readDelay;
      return found;
    },
    then: (resolve: (v: unknown) => void) => resolve(rows),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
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
    req.organizationId = organizationId;
    next();
  },
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = masterAdmin ? "master_admin" : "admin";
    next();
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
    organizationId = "org-1";
    failSelect = null;
    readDelay = undefined;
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

  const project = (id: number) => `http://testkey@127.0.0.1:${sentryPort}/${id}`;
  const sentTo = () => envelopes.map((envelope) => envelope.url.split("/")[2]);

  /** The project ids of the Sentry clients closed so far, in order. */
  async function watchClosedClients() {
    const { ServerRuntimeClient } = await import("@sentry/core/server");
    const close = vi.spyOn(ServerRuntimeClient.prototype, "close");
    return () => (close.mock.contexts as InstanceType<typeof ServerRuntimeClient>[]).map((c) => c.getDsn()?.projectId);
  }

  it("does not go back to a removed DSN when a slow read ends after the removal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    storeSentryDsn(standIn());
    let finishRead = () => {};
    readDelay = new Promise((resolve) => (finishRead = resolve));
    const slowRead = fetch(url("/sentry"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await send("/sentry", "PUT", { dsn: "" })).status).toBe(200);
    finishRead();
    expect((await slowRead).status).toBe(200);

    const { reportError } = await import("../lib/error-reporting.js");
    reportError(new Error("marker-india"), "test", "org-1");
    // Real settle wait on purpose: asserts that no envelope arrives.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(envelopes).toEqual([]);
  }, 15_000);

  it("closes a Sentry client once no organisation uses its DSN", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const closed = await watchClosedClients();
    const { reportError } = await import("../lib/error-reporting.js");
    const report = async (org: string, expected: number) => {
      reportError(new Error("marker-echo"), "test", org);
      await vi.waitFor(() => expect(envelopes).toHaveLength(expected), { timeout: 10_000 });
    };
    const save = async (org: string, dsn: string) => {
      organizationId = org;
      expect((await send("/sentry", "PUT", { dsn })).status).toBe(200);
    };
    await save("org-1", project(1));
    await save("org-2", project(1));
    await report("org-1", 1);

    await save("org-1", project(1)); // unchanged
    await save("org-1", project(2)); // org-2 still uses project 1
    await report("org-2", 2);
    await report("org-1", 3);
    expect(closed()).toEqual([]);

    await save("org-2", ""); // nobody uses project 1 any more
    await vi.waitFor(() => expect(closed()).toEqual(["1"]));
    await save("org-1", project(3));
    await vi.waitFor(() => expect(closed()).toEqual(["1", "2"]));
    expect(sentTo()).toEqual(["1", "1", "2"]);
  }, 15_000);

  it("still sends a report that was on its way when the DSN was replaced", async () => {
    const closed = await watchClosedClients();
    const { rememberSentryDsn, reportError } = await import("../lib/error-reporting.js");

    rememberSentryDsn("org-1", project(1));
    reportError(new Error("marker-foxtrot"), "test", "org-1");
    rememberSentryDsn("org-1", project(2)); // the client for project 1 is not even built yet

    await vi.waitFor(() => expect(closed()).toEqual(["1"]), { timeout: 10_000 });
    await vi.waitFor(() => expect(sentTo()).toEqual(["1"]), { timeout: 10_000 });
  }, 15_000);

  it("keeps a limited number of Sentry clients, building a dropped one again", async () => {
    const closed = await watchClosedClients();
    const { MAX_SENTRY_CLIENTS, rememberSentryDsn, reportError } = await import("../lib/error-reporting.js");
    expect(MAX_SENTRY_CLIENTS).toBeGreaterThan(0);

    for (let id = 1; id <= MAX_SENTRY_CLIENTS + 1; id++) {
      rememberSentryDsn(`org-${id}`, project(id));
      reportError(new Error("marker-golf"), "test", `org-${id}`);
    }
    await vi.waitFor(() => expect(closed()).toEqual(["1"]), { timeout: 10_000 });
    await vi.waitFor(() => expect(envelopes).toHaveLength(MAX_SENTRY_CLIENTS + 1), { timeout: 10_000 });

    envelopes.length = 0;
    reportError(new Error("marker-hotel"), "test", "org-1");
    await vi.waitFor(() => expect(sentTo()).toEqual(["1"]), { timeout: 10_000 });
  }, 30_000);
});
