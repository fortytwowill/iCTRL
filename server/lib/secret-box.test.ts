// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError } from "./errors.js";
import { assertEncryptionKeyUsable, isSealed, openSecret, sealSecret } from "./secret-box.js";
import { openSettingSecret, sealSettingSecret, sealedSettingValue } from "./setting-secrets.js";

const SCOPE = "org-1:email";

describe("secret box", () => {
  beforeEach(() => {
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("opens what it sealed, and the sealed text does not contain the secret", () => {
    const sealed = sealSecret("re_typed_key", SCOPE);

    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain("re_typed_key");
    expect(openSecret(sealed, SCOPE)).toBe("re_typed_key");
  });

  it("never seals the same text the same way twice", () => {
    expect(sealSecret("same", SCOPE)).not.toBe(sealSecret("same", SCOPE));
  });

  it("returns a value stored before sealing as it is, with or without an encryption key", () => {
    expect(openSecret("re_plain", SCOPE)).toBe("re_plain");
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
    expect(openSecret("re_plain", SCOPE)).toBe("re_plain");
  });

  it("keeps an empty value empty, which is how a secret is cleared", () => {
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
    expect(sealSecret("", SCOPE)).toBe("");
    expect(openSecret("", SCOPE)).toBe("");
  });

  it("refuses to seal without an encryption key", () => {
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
    expect(() => sealSecret("re_typed_key", SCOPE)).toThrow(ConflictError);
    expect(() => sealSecret("re_typed_key", SCOPE)).toThrow("SETTINGS_ENCRYPTION_KEY");
  });

  it("fails clearly on a changed value, another encryption key, no key, or another organization", () => {
    const sealed = sealSettingSecret("org-1", "email", "re_typed_key");
    const at = sealed.length - 5;
    const changed = sealed.slice(0, at) + (sealed[at] === "A" ? "B" : "A") + sealed.slice(at + 1);

    expect(() => openSecret(changed, SCOPE)).toThrow("cannot be read");
    expect(() => openSettingSecret("org-2", "email", sealed)).toThrow("cannot be read");
    expect(() => openSettingSecret("org-1", "sms", sealed)).toThrow("cannot be read");
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    expect(() => openSecret(sealed, SCOPE)).toThrow("cannot be read");
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
    expect(() => openSecret(sealed, SCOPE)).toThrow("cannot be read");
  });

  it("accepts an absent encryption key at startup but not a malformed one", () => {
    expect(() => assertEncryptionKeyUsable()).not.toThrow();
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");
    expect(() => assertEncryptionKeyUsable()).not.toThrow();
    for (const bad of ["short", randomBytes(16).toString("base64"), "x".repeat(44)]) {
      vi.stubEnv("SETTINGS_ENCRYPTION_KEY", bad);
      expect(() => assertEncryptionKeyUsable(), bad).toThrow("openssl rand -base64 32");
    }
  });
});

describe("sealedSettingValue", () => {
  beforeEach(() => {
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["email", "resendApiKey"],
    ["sms", "authToken"],
    ["ai_assistant", "apiKey"],
  ] as const)("seals the secret in a %s row, keeps the rest, and finds nothing to do the second time", (key, field) => {
    const stored = JSON.stringify({ [field]: "plain-secret", from: "a@b.test", enabled: true });

    const sealed = sealedSettingValue("org-1", key, stored)!;

    const { [field]: secret, ...rest } = JSON.parse(sealed);
    expect(isSealed(secret)).toBe(true);
    expect(openSettingSecret("org-1", key, secret)).toBe("plain-secret");
    expect(rest).toEqual({ from: "a@b.test", enabled: true });
    expect(sealedSettingValue("org-1", key, sealed)).toBeNull();
  });

  it.each([
    ["a row with no secret", "email", JSON.stringify({ from: "a@b.test" })],
    ["a cleared secret", "sms", JSON.stringify({ authToken: "" })],
    ["a row that is not JSON", "email", "{nope"],
    ["an empty row", "email", null],
  ] as const)("leaves %s alone", (_what, key, stored) => {
    expect(sealedSettingValue("org-1", key, stored)).toBeNull();
  });
});
