// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type * as Dns from "node:dns";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { BlockedAddressError, isPublicAddress, post } from "./public-http.js";

// "rebind.test" passes any check on the name and resolves to this machine.
vi.mock("node:dns", async (importOriginal) => {
  const real = await importOriginal<typeof Dns>();
  const lookup = (host: string, options: object, done: (...args: unknown[]) => void) =>
    host === "rebind.test"
      ? done(null, [{ address: "127.0.0.1", family: 4 }])
      : (real.lookup as (...args: unknown[]) => void)(host, options, done);
  return { ...real, default: { ...real, lookup }, lookup };
});

describe("post", () => {
  it("never connects to an internal address, written out or behind a name", async () => {
    let requests = 0;
    const internal = createServer((_req, res) => {
      requests++;
      res.end();
    });
    await new Promise<void>((resolve) => internal.listen(0, "127.0.0.1", resolve));
    const { port } = internal.address() as AddressInfo;
    const send = (host: string) =>
      post(new URL(`http://${host}:${port}/`), {
        body: "x",
        signal: AbortSignal.timeout(2_000),
        allowPrivate: false,
      });

    try {
      for (const host of ["127.0.0.1", "[::ffff:127.0.0.1]", "2130706433", "localhost", "rebind.test"]) {
        await expect(send(host), host).rejects.toBeInstanceOf(BlockedAddressError);
      }
      expect(requests).toBe(0);
    } finally {
      await new Promise((resolve) => internal.close(resolve));
    }
  });

  it("tells public addresses from the rest", () => {
    for (const address of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      "0.0.0.0", "10.1.2.3", "100.100.100.200", "127.0.0.2", "169.254.169.254", "172.31.255.255",
      "192.168.1.1", "168.63.129.16", "224.0.0.1", "255.255.255.255", "::", "::1", "fd00::1",
      "fe80::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "not-an-address",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });
});
