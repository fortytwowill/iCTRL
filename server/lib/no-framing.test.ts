// @vitest-environment node
import { expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { noFraming } from "./no-framing.js";

it("tells the browser not to show any response inside another page", async () => {
  const server = express().use(noFraming).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const { headers } = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/any`);
    expect(headers.get("x-frame-options")).toBe("DENY");
  } finally {
    server.close();
  }
});
