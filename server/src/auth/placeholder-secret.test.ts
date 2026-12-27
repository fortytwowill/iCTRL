// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));

// A secret printed in this public repo lets anyone forge a session.
describe("example BETTER_AUTH_SECRET", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["your-super-secret-key-change-this-in-production", "generate-with-openssl-rand-base64-32", "change-me-in-production"])(
    "refuses to start with %s",
    async (secret) => {
      vi.stubEnv("BETTER_AUTH_SECRET", secret);
      vi.resetModules();
      await expect(import("./index.js")).rejects.toThrow(/published example/);
    },
  );
});

// Short secrets can be guessed offline from one signed cookie.
describe("short BETTER_AUTH_SECRET", () => {
  afterEach(() => vi.unstubAllEnvs());

  async function start(secret: string, nodeEnv: string) {
    vi.stubEnv("BETTER_AUTH_SECRET", secret);
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.resetModules();
    await import("./index.js");
  }

  it("refuses to start in production under 32 characters", async () => {
    await expect(start("x".repeat(31), "production")).rejects.toThrow(/at least 32 characters/);
    await expect(start("x".repeat(32), "production")).resolves.toBeUndefined();
  });

  it("leaves development alone", async () => {
    await expect(start("short", "development")).resolves.toBeUndefined();
  });
});

// Compose publishes on every interface unless a mapping names one.
describe("compose.yaml", () => {
  it("publishes the database on loopback only", () => {
    const db = readFileSync("compose.yaml", "utf8").split(/^ {2}db:$/m)[1].split(/^ {2}\w+:$/m)[0];
    const ports = db.split(/^ {4}ports:\n/m)[1].split(/^ {4}\w+:/m)[0].match(/^ {6}- .*$/gm);
    expect(ports).not.toBeNull();
    for (const port of ports!) expect(port).toMatch(/^ {6}- "127\.0\.0\.1:/);
  });
});
