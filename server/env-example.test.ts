// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// .env.example is public, so any password it ships is one an attacker already knows.
describe(".env.example database credentials", () => {
  const env = readFileSync(".env.example", "utf8");

  it("leaves POSTGRES_PASSWORD empty, so Compose refuses to start until one is set", () => {
    expect(env).toMatch(/^POSTGRES_PASSWORD=$/m);
  });

  it("marks the DATABASE_URL password as a placeholder", () => {
    const url = /^DATABASE_URL="(.+)"$/m.exec(env)?.[1] ?? "";
    expect(new URL(url).password).toBe("CHANGE_ME");
  });
});
