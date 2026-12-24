// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserConfig } from "vite";

async function serverConfig(env: Record<string, string | undefined> = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const { default: config } = await import("../vite.config");
  const resolved = (config as (env: { mode: string; command: "serve" }) => UserConfig)({
    mode: "development",
    command: "serve",
  });
  return resolved.server;
}

describe("the development web server", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("listens on this machine only and names no other host", async () => {
    const server = await serverConfig({ VITE_HOST: undefined, VITE_ALLOWED_HOSTS: undefined });

    expect(server?.host).toBe("localhost");
    expect(server?.allowedHosts).toEqual([]);
  });

  it("opens to the network and to named hosts when a developer asks for it", async () => {
    const server = await serverConfig({ VITE_HOST: "0.0.0.0", VITE_ALLOWED_HOSTS: "dev.example.test, 192.0.2.7," });

    expect(server?.host).toBe("0.0.0.0");
    expect(server?.allowedHosts).toEqual(["dev.example.test", "192.0.2.7"]);
  });
});
