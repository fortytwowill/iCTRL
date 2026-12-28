// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * `PATCH /api/auth/profile` took every field on trust.
 *
 *  - `{"name":""}` answered 200 and stored a blank display name, although the
 *    Save button in src/pages/ProfileSettings.tsx refuses to send one.
 *  - `labelFormat` went straight to `JSON.stringify`, so the twelve text inputs
 *    in src/components/profile/LabelFormatSettings.tsx stored their raw
 *    strings: a saved format arrived as
 *    `{"sheet":{"width":"10","height":11},"grid":{"columns":"14","rows":"15"}}`,
 *    and `{"sheet":{"width":"-5"},"grid":{"columns":"0"}}` was persisted as
 *    readily, although a sheet of zero cannot be printed.
 */

const writes: Record<string, unknown>[] = [];

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        writes.push(values);
        return {
          where: () => ({
            returning: async () => [
              {
                id: "user-1",
                name: values.name ?? "User",
                email: "user@example.com",
                image: null,
                label_format: values.labelFormat ?? null,
              },
            ],
          }),
        };
      },
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  invitation: {},
  member: {},
  organization: {},
  user: { id: "id", name: "name", email: "email", image: "image", labelFormat: "label_format" },
}));

vi.mock("../src/auth/index.js", () => ({ auth: { api: {} } }));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "user-1", email: "user@example.com", name: "User" };
    req.organizationId = "org-1";
    next();
  },
}));

const VALID_FORMAT = {
  id: "custom",
  name: "Custom Format",
  unit: "in",
  sheet: { width: 8.5, height: 11 },
  label: { width: 2, height: 1 },
  grid: { columns: 4, rows: 10 },
  margins: { top: 0.5, bottom: 0.5, left: 0.25, right: 0.25 },
  gap: { horizontal: 0.1, vertical: 0 },
};

async function startServer() {
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("PATCH /api/auth/profile", () => {
  let server: Server | undefined;
  let port = 0;

  async function patch(body: unknown) {
    return fetch(`http://127.0.0.1:${port}/api/auth/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    writes.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it.each(["", "   ", "\t\n"])("refuses the display name %j", async (name) => {
    const response = await patch({ name });

    expect(response.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  // Postgres cannot store it: without the check this is a 500.
  it("refuses a NUL character", async () => {
    const response = await patch({ name: "Ada\u0000" });

    expect(response.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it.each([
    ["name", 200],
    ["image", 2000],
  ])("caps %s at %i characters", async (field, max) => {
    expect((await patch({ [field]: "x".repeat(max) })).status).toBe(200);
    writes.length = 0;

    expect((await patch({ [field]: "x".repeat(max + 1) })).status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it("stores a display name trimmed", async () => {
    const response = await patch({ name: "  Ada Lovelace  " });

    expect(response.status).toBe(200);
    expect(writes).toEqual([{ name: "Ada Lovelace" }]);
  });

  it("stores label geometry as numbers, whatever the form sent", async () => {
    const response = await patch({
      labelFormat: {
        ...VALID_FORMAT,
        sheet: { width: "10", height: 11 },
        grid: { columns: "14", rows: "15" },
      },
    });

    expect(response.status).toBe(200);
    const stored = JSON.parse(String(writes[0].labelFormat));
    expect(stored.sheet).toEqual({ width: 10, height: 11 });
    expect(stored.grid).toEqual({ columns: 14, rows: 15 });
  });

  it.each([
    ["a negative sheet width", { sheet: { width: "-5", height: 11 } }],
    ["a zero sheet height", { sheet: { width: 8.5, height: 0 } }],
    ["zero columns", { grid: { columns: "0", rows: 10 } }],
    ["a negative row count", { grid: { columns: 4, rows: -1 } }],
    ["a negative margin", { margins: { top: -0.5, bottom: 0.5, left: 0.25, right: 0.25 } }],
    ["a negative gap", { gap: { horizontal: -0.1, vertical: 0 } }],
    ["a non-numeric width", { sheet: { width: "wide", height: 11 } }],
    ["a missing grid", { grid: undefined }],
  ])("refuses %s", async (_label, override) => {
    const response = await patch({ labelFormat: { ...VALID_FORMAT, ...override } });

    expect(response.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it("names the offending field in the refusal", async () => {
    const response = await patch({
      labelFormat: { ...VALID_FORMAT, sheet: { width: "-5", height: 11 } },
    });

    const body = (await response.json()) as { error?: string };
    expect(body.error).toMatch(/sheet\.width/);
  });

  it("allows a zero margin and a zero gap, which are ordinary", async () => {
    const response = await patch({
      labelFormat: {
        ...VALID_FORMAT,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        gap: { horizontal: 0, vertical: 0 },
      },
    });

    expect(response.status).toBe(200);
    expect(writes).toHaveLength(1);
  });

  it("still clears the stored format when sent null", async () => {
    const response = await patch({ labelFormat: null });

    expect(response.status).toBe(200);
    expect(writes).toEqual([{ labelFormat: null }]);
  });

  it("refuses a language the app does not have", async () => {
    expect((await patch({ language: "de" })).status).toBe(400);
    expect((await patch({ language: "es" })).status).toBe(200);
  });

  it("still refuses a body with no supported field", async () => {
    const response = await patch({ nickname: "Ada" });

    expect(response.status).toBe(400);
    expect(writes).toHaveLength(0);
  });
});
