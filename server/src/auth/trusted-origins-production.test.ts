// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));

describe("Better Auth trusted origins with nothing configured", () => {
  afterEach(() => vi.unstubAllEnvs());

  async function origins(nodeEnv: string) {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-not-a-real-one-32-chars");
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example");
    vi.stubEnv("BETTER_AUTH_TRUSTED_ORIGINS", "");
    vi.stubEnv("APP_URL", "");
    vi.resetModules();
    return (await import("./index.js")).authTrustedOrigins();
  }

  it("trusts only the server's own origin in production", async () => {
    expect(await origins("production")).toEqual(["https://app.example"]);
  });

  it("still trusts the Vite dev server in development", async () => {
    expect(await origins("development")).toEqual(["https://app.example", "http://localhost:8080"]);
  });
});
