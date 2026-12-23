// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { clientIp, trustProxySetting } from "./client-ip.js";

/**
 * Better Auth trusts a single X-Forwarded-For value as the client address and
 * refuses to resolve a multi-hop one, which would put every client in one
 * rate-limit bucket. The middleware must replace whatever the caller sent
 * with the address Express resolved under the configured trust policy.
 */

describe("clientIp", () => {
  let server: Server | undefined;
  let port = 0;
  let seen: string[] = [];

  async function start(trustProxy: boolean | number) {
    const app = express();
    app.set("trust proxy", trustProxy);
    app.use(clientIp);
    app.get("/", (req, res) => {
      seen.push(String(req.headers["x-forwarded-for"]));
      res.json({ ip: req.ip });
    });
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server!.address() as AddressInfo).port;
  }

  async function get(forwardedFor: string) {
    const response = await fetch(new URL(`http://127.0.0.1:${port}/`), {
      headers: { "X-Forwarded-For": forwardedFor },
    });
    return response.json() as Promise<{ ip: string }>;
  }

  beforeEach(() => {
    seen = [];
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("replaces a forged single header with the socket address by default", async () => {
    await start(false);
    const body = await get("1.2.3.4");
    expect(body.ip).not.toBe("1.2.3.4");
    expect(seen).toEqual([body.ip]);
  });

  it("resolves a multi-hop chain from the right when one proxy is trusted", async () => {
    await start(1);
    // With one trusted hop Express resolves an address out of the chain, and
    // the rewritten header holds that single value — not a chain Better Auth
    // would refuse to resolve into one rate-limit bucket key.
    const body = await get("1.2.3.4, 203.0.113.9");
    expect(body.ip).toBe("203.0.113.9");
    expect(seen).toEqual(["203.0.113.9"]);
  });

  it("reads TRUST_PROXY as a hop count or leaves it off", () => {
    const original = process.env.TRUST_PROXY;
    try {
      delete process.env.TRUST_PROXY;
      expect(trustProxySetting()).toBe(false);
      process.env.TRUST_PROXY = "1";
      expect(trustProxySetting()).toBe(1);
      process.env.TRUST_PROXY = "10.0.0.0/8";
      expect(trustProxySetting()).toBe("10.0.0.0/8");
    } finally {
      if (original === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = original;
    }
  });
});
