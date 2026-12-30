// @vitest-environment node
import type http from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { afterAll, expect, it, vi } from "vitest";
import { startTracing } from "./tracing.js";

let server: http.Server | undefined;
afterAll(() => {
  server?.close();
  vi.unstubAllEnvs();
});

it("exports the request path without link tokens, invitation ids or the query", async () => {
  let exported = "";
  // Requests to the collector and to the traced application both land here.
  const listener: http.RequestListener = (req, res) => {
    req.on("data", (chunk: Buffer) => {
      if (req.url === "/v1/traces") exported += chunk.toString();
    });
    req.on("end", () => res.end("{}"));
  };
  // The port has to be known before tracing starts, and `http` loaded after it to be instrumented.
  const { default: plainHttp } = await import("node:http");
  server = plainHttp.createServer(listener);
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", origin);
  vi.stubEnv("OTEL_BSP_SCHEDULE_DELAY", "20");
  startTracing();
  createRequire(import.meta.url)("http");

  for (const path of [
    "/api/auth/reset-password/SECRET-1?callbackURL=%2Flogin",
    "/api/auth/invitations/SECRET-2",
    "/api/invitations/SECRET-3",
    "/login?token=SECRET-4&confirmed=1",
    "/accept-invitation?invitation=SECRET-5",
    "/api/auth/verify-email?token=SECRET-6",
    "/last-one",
  ]) {
    await fetch(origin + path);
  }

  await vi.waitFor(() => expect(exported).toContain("/last-one"), 5000);
  expect(exported).toContain("/api/auth/reset-password/");
  expect(exported).toContain('"/login"');
  expect(exported).not.toContain("SECRET");
});
