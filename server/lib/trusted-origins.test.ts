// @vitest-environment node
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deploymentAddresses, invitationLink } from "./trusted-origins.js";

describe("deployment addresses", () => {
  afterEach(() => vi.unstubAllEnvs());

  function deploy(env: Record<string, string>) {
    for (const name of ["NODE_ENV", "APP_URL", "BETTER_AUTH_URL", "BETTER_AUTH_TRUSTED_ORIGINS"]) {
      vi.stubEnv(name, env[name] ?? "");
    }
  }

  // An Origin header has no trailing slash, so a configured one would never match.
  it("drops trailing slashes from every configured address", () => {
    deploy({
      NODE_ENV: "production",
      APP_URL: "https://app.example/",
      BETTER_AUTH_URL: "https://api.example/",
      BETTER_AUTH_TRUSTED_ORIGINS: "https://other.example/, https://app.example",
    });
    expect(deploymentAddresses().trustedOrigins).toEqual([
      "https://api.example",
      "https://app.example",
      "https://other.example",
    ]);
  });

  it("drops blanks and repeats from the configured list", () => {
    deploy({
      NODE_ENV: "production",
      BETTER_AUTH_URL: "https://ictrl.example",
      BETTER_AUTH_TRUSTED_ORIGINS: " https://a.example , ,, https://b.example,https://a.example ",
    });
    expect(deploymentAddresses().trustedOrigins).toEqual([
      "https://ictrl.example",
      "https://a.example",
      "https://b.example",
    ]);
  });

  // The API lets these origins act with a session cookie, so nothing is added by default.
  it("trusts only its own origin in production with nothing else configured", () => {
    deploy({ NODE_ENV: "production", BETTER_AUTH_URL: "https://ictrl.example" });
    expect(deploymentAddresses()).toEqual({
      serverUrl: "https://ictrl.example",
      appOrigin: "https://ictrl.example",
      trustedOrigins: ["https://ictrl.example"],
    });
  });

  // Deployments start from a copy of the template, and the guide does not have them edit this list.
  it("trusts no localhost page in production when .env.example is copied", () => {
    const template = parse(readFileSync(".env.example"));
    deploy({ ...template, NODE_ENV: "production", BETTER_AUTH_URL: "https://ictrl.example" });
    expect(deploymentAddresses().trustedOrigins).toEqual(["https://ictrl.example"]);
  });

  it("trusts the web application's own address, wherever it is served", () => {
    deploy({ NODE_ENV: "production", BETTER_AUTH_URL: "https://api.example", APP_URL: "  https://app.example//  " });
    expect(deploymentAddresses()).toMatchObject({
      appOrigin: "https://app.example",
      trustedOrigins: ["https://api.example", "https://app.example"],
    });
  });

  it("lands on and trusts the Vite dev server outside production", () => {
    deploy({ NODE_ENV: "development", BETTER_AUTH_URL: "http://localhost:3101" });
    expect(deploymentAddresses()).toMatchObject({
      appOrigin: "http://localhost:8080",
      trustedOrigins: ["http://localhost:3101", "http://localhost:8080"],
    });
  });

  it("links an invitation to the web application", () => {
    deploy({ NODE_ENV: "production", BETTER_AUTH_URL: "https://ictrl.example" });
    expect(invitationLink("a/b")).toBe("https://ictrl.example/accept-invitation?invitation=a%2Fb");
  });

  it("refuses to build an invitation link in production without a configured address", () => {
    deploy({ NODE_ENV: "production" });
    expect(() => invitationLink("1")).toThrow(/APP_URL or BETTER_AUTH_URL/);
  });
});
