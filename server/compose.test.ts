// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync("compose.yaml", "utf8");
const app = compose.slice(compose.indexOf("\n  app:"), compose.indexOf("\n  db:"));

/** Set by the image, by this repository's browser tests, or by Compose under another name. */
const NOT_FORWARDED = ["NODE_ENV", "VISUAL_AUDIT"];

function serverVariables(): string[] {
  const names = new Set<string>();
  for (const file of readdirSync("server", { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const source = readFileSync(path.join("server", file), "utf8");
    for (const [, name] of source.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) names.add(name);
  }
  return [...names].filter((name) => !NOT_FORWARDED.includes(name)).sort();
}

describe("compose.yaml", () => {
  // A variable that is documented but not listed here never reaches the container.
  it.each(serverVariables())("passes %s to the app", (name) => {
    expect(app).toMatch(new RegExp(`^\\s+- "?${name}=`, "m"));
  });

  it("leaves TRUST_PROXY off unless the operator sets it", () => {
    expect(app).toMatch(/^\s+- "?TRUST_PROXY=\$\{TRUST_PROXY:-\}"?$/m);
  });
});

describe(".env.example with Compose", () => {
  // Inside the app container localhost is the container itself, so a value here
  // would replace the bundled mail catcher with an address nothing listens on.
  it("does not set SMTP_URL to the host's loopback", () => {
    expect(readFileSync(".env.example", "utf8")).not.toMatch(/^SMTP_URL=.*(localhost|127\.0\.0\.1)/m);
  });
});

describe("container images", () => {
  // A tag can be moved to other content; a digest cannot.
  it("are pinned to a version and a digest", () => {
    const services = [...compose.matchAll(/^\s+image: (\S+)/gm)];
    const stages = [...readFileSync("Dockerfile", "utf8").matchAll(/^FROM (\S+)/gm)];
    expect(services).not.toHaveLength(0);
    expect(stages).not.toHaveLength(0);
    for (const [, image] of [...services, ...stages]) {
      expect(image).toMatch(/:[\w.-]+@sha256:[0-9a-f]{64}$/);
      expect(image).not.toContain(":latest@");
    }
  });
});

describe(".dockerignore", () => {
  it("keeps every .env file out of the image but lets the template in", () => {
    const lines = readFileSync(".dockerignore", "utf8").split("\n");
    expect(lines).toContain("**/.env");
    expect(lines).toContain("**/.env.*");
    expect(lines.indexOf("!.env.example")).toBeGreaterThan(lines.indexOf("**/.env.*"));
  });
});
