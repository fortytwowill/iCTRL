// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Screenshot upload on POST /api/bug-reports: stored as base64 text on the
 * row with a server-sniffed mime (magic bytes, never the client header),
 * capped at 5 MB, and absent (all NULL) when no file is sent — including
 * the legacy JSON contract.
 */

const inserted: Record<string, unknown>[] = [];
let quotaUsed = 0;
/** What everybody together has stored. */
let totalStored = 0;
let reportCount = 0;
/** The part of them that the reporter sent. */
let ownCount = 0;
let isMember = true;

vi.mock("../db/index.js", () => {
  const makeInsert = () => ({
    values: (v: Record<string, unknown>) => {
      inserted.push(v);
      return {
        returning: async () => [{ id: v.id, title: v.title, created_at: new Date(0).toISOString() }],
      };
    },
  });
  const makeSelect = (columns: object) => ({
    from: () => ({
      // Only the sum over all accounts has no condition.
      then: (resolve: (rows: unknown) => void) => resolve([{ total: totalStored }]),
      where: async () => [
        "own" in columns ? { own: ownCount } : "reports" in columns ? { reports: reportCount } : { total: quotaUsed },
      ],
    }),
  });
  const tx = { execute: async () => [], select: makeSelect, insert: makeInsert };
  return {
    get accountDb() {
      return (this as { db?: unknown }).db;
    },
    db: {
      select: makeSelect,
      insert: makeInsert,
      transaction: async (
        cb: (client: {
          execute: () => Promise<unknown>;
          select: typeof makeSelect;
          insert: typeof makeInsert;
        }) => unknown,
      ) => cb(tx),
    },
  };
});

vi.mock("../db/schema.js", () => ({
  bugReports: {
    id: "id",
    title: "title",
    createdAt: "created_at",
    userId: "user_id",
    screenshotSize: "screenshot_size",
    screenshotData: "screenshot_data",
  },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  membershipOf: async () => (isMember ? { id: "member-1", role: "user" } : undefined),
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "reporter-1";
    req.organizationId = "org-1";
    next();
  },
}));

async function startServer() {
  const { default: bugReportsRouter } = await import("./bug-reports.js");
  const app = express();
  app.use(express.json());
  app.use("/api/bug-reports", bugReportsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("POST /api/bug-reports screenshot", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    inserted.length = 0;
    quotaUsed = 0;
    totalStored = 0;
    reportCount = 0;
    ownCount = 0;
    isMember = true;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  const url = () => `http://127.0.0.1:${port}/api/bug-reports`;

  it("stores a PNG screenshot as base64 with sniffed mime and byte size", async () => {
    const pngBytes = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(64, 0x61)]);
    const formData = new FormData();
    formData.set("description", "The button is broken");
    formData.set("pageUrl", "http://127.0.0.1:5173/items");
    formData.set("screenshot", new Blob([pngBytes], { type: "image/png" }), "screenshot.png");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(201);
    expect(inserted).toHaveLength(1);
    expect(inserted[0].screenshotMime).toBe("image/png");
    expect(inserted[0].screenshotData).toBe(pngBytes.toString("base64"));
    expect(inserted[0].screenshotSize).toBe(pngBytes.length);
  });

  // The form is parsed after the application-wide check has run.
  it("refuses a NUL character in a form field", async () => {
    const formData = new FormData();
    formData.set("description", "Broken\u0000");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it("keeps the legacy JSON contract with all screenshot columns null", async () => {
    const response = await fetch(url(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Legacy report",
        pageUrl: "http://127.0.0.1:5173/items",
      }),
    });

    expect(response.status).toBe(201);
    expect(inserted).toHaveLength(1);
    expect(inserted[0].screenshotMime).toBeNull();
    expect(inserted[0].screenshotData).toBeNull();
    expect(inserted[0].screenshotSize).toBeNull();
  });

  it("rejects a screenshot larger than 5 MB with 413 and inserts nothing", async () => {
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 0x61);
    PNG_SIGNATURE.copy(oversized, 0);
    const formData = new FormData();
    formData.set("description", "Too big");
    formData.set("screenshot", new Blob([oversized], { type: "image/png" }), "big.png");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "Screenshot must be 5 MB or smaller",
    });
    expect(inserted).toHaveLength(0);
  });

  it("rejects non-image bytes despite a PNG name and header, by magic-byte sniffing", async () => {
    const formData = new FormData();
    formData.set("description", "Not actually an image");
    formData.set("screenshot", new Blob(["hello"], { type: "image/png" }), "x.png");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Screenshot must be a PNG, JPEG, WebP or GIF image",
    });
    expect(inserted).toHaveLength(0);
  });

  it("rejects an oversized text field with 413 and inserts nothing", async () => {
    const formData = new FormData();
    formData.set("description", "x".repeat(70 * 1024));
    formData.set("pageUrl", "http://127.0.0.1:5173/items");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "Bug report is too large",
    });
    expect(inserted).toHaveLength(0);
  });

  it("rejects a screenshot that would exceed the per-user storage quota", async () => {
    quotaUsed = 50 * 1024 * 1024 - 10;
    const pngBytes = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(64, 0x61)]);
    const formData = new FormData();
    formData.set("description", "Over quota");
    formData.set("screenshot", new Blob([pngBytes], { type: "image/png" }), "screenshot.png");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "Screenshot storage quota exceeded",
    });
    expect(inserted).toHaveLength(0);
  });

  it("refuses a screenshot, but not the report, once all accounts together have stored 2 GB", async () => {
    const png = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(64, 0x61)]);
    const report = (withScreenshot: boolean) => {
      const formData = new FormData();
      formData.set("description", "Full");
      if (withScreenshot) formData.set("screenshot", new Blob([png], { type: "image/png" }), "a.png");
      return fetch(url(), { method: "POST", body: formData });
    };
    totalStored = 2 * 1024 ** 3 - png.length;
    expect((await report(true)).status).toBe(201);

    totalStored++;
    const refused = await report(true);
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { error: string }).error).toMatch(/without a screenshot/);
    expect((await report(false)).status).toBe(201);
    expect(inserted).toHaveLength(2);
  });

  it("accepts a screenshot that exactly fills the remaining quota", async () => {
    const pngBytes = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(64, 0x61)]);
    quotaUsed = 50 * 1024 * 1024 - pngBytes.length;
    const formData = new FormData();
    formData.set("description", "Exactly at quota");
    formData.set("screenshot", new Blob([pngBytes], { type: "image/png" }), "screenshot.png");

    const response = await fetch(url(), { method: "POST", body: formData });

    expect(response.status).toBe(201);
    expect(inserted).toHaveLength(1);
    expect(inserted[0].screenshotSize).toBe(pngBytes.length);
  });

  it("refuses an eleventh report in an hour without storing it", async () => {
    const report = () =>
      fetch(url(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Again" }),
      });
    for (let i = 0; i < 10; i++) expect((await report()).status).toBe(201);

    const response = await report();

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(inserted).toHaveLength(10);
  });

  it.each([
    { stored: 499, own: 99, member: true, status: 201, error: undefined },
    { stored: 500, own: 0, member: true, status: 429, error: "Your organization has reached the maximum of 500 bug reports" },
    // One member must leave room for the others.
    { stored: 100, own: 100, member: true, status: 429, error: "You have reached the maximum of 100 bug reports" },
    { stored: 0, own: 100, member: false, status: 429, error: "You have reached the maximum of 100 bug reports" },
  ])("answers $status with $stored reports stored, $own of them their own (member: $member)", async (c) => {
    reportCount = c.stored;
    ownCount = c.own;
    isMember = c.member;

    const response = await fetch(url(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "One more" }),
    });

    expect(response.status).toBe(c.status);
    expect(((await response.json()) as { error?: string }).error).toBe(c.error);
    expect(inserted).toHaveLength(c.status === 201 ? 1 : 0);
  });

  it("files a removed member's report under no organisation", async () => {
    const report = () =>
      fetch(url(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: "Still here" }),
      });
    expect((await report()).status).toBe(201);
    isMember = false;

    expect((await report()).status).toBe(201);

    expect(inserted.map((row) => row.organizationId)).toEqual(["org-1", null]);
  });
});
