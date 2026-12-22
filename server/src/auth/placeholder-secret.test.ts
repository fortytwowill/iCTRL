// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/index.js", () => ({ db: {} }));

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

// Compose publishes on every interface unless a mapping names one.
describe("compose.yaml", () => {
  it("publishes the database on loopback only", () => {
    const db = readFileSync("compose.yaml", "utf8").split(/^ {2}db:$/m)[1].split(/^ {2}\w+:$/m)[0];
    const ports = db.split(/^ {4}ports:\n/m)[1].split(/^ {4}\w+:/m)[0].match(/^ {6}- .*$/gm);
    expect(ports).toEqual(['      - "127.0.0.1:${POSTGRES_PORT:-5433}:5432"']);
  });
});
