import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { ConflictError } from "./route-errors.js";

/**
 * Encrypts the provider keys an organisation saves (Resend, Twilio, AI), so a copy
 * of the database does not hold them in readable form. AES-256-GCM under
 * SETTINGS_ENCRYPTION_KEY, which is separate from BETTER_AUTH_SECRET so that either
 * can be replaced without breaking the other.
 *
 * A sealed value is `v1:<iv>:<ciphertext and tag>`. Anything else is a value stored
 * before sealing existed and is used as it is.
 */
const VERSION = "v1";
const SEALED = /^v1:([\w-]{16}):([\w-]{22,})$/;
const TAG_BYTES = 16;

const HOW_TO_GENERATE = "Generate one with: openssl rand -base64 32";

function encryptionKey(): Buffer | null {
  const raw = process.env.SETTINGS_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  // Compared re-encoded, because Buffer.from skips characters that are not base64.
  if (key.length !== 32 || key.toString("base64") !== raw) {
    throw new Error(`SETTINGS_ENCRYPTION_KEY must be 32 bytes in base64. ${HOW_TO_GENERATE}`);
  }
  return key;
}

/** Stops a server whose key is malformed at startup rather than at the first save. */
export function assertEncryptionKeyUsable(): void {
  if (!encryptionKey()) {
    console.warn(`SETTINGS_ENCRYPTION_KEY is not set: provider keys cannot be saved. ${HOW_TO_GENERATE}`);
  }
}

export class SecretUnreadableError extends Error {
  constructor() {
    super("The saved key cannot be read with this server's SETTINGS_ENCRYPTION_KEY. Enter it again in Configurations.");
  }
}

/** Ties a sealed value to its organisation and setting, so it cannot be moved to another row. */
export function secretScope(organizationId: string, settingKey: string): string {
  return `${organizationId}:${settingKey}`;
}

export function isSealed(value: string): boolean {
  return SEALED.test(value);
}

export function sealSecret(plain: string, scope: string): string {
  if (plain === "") return "";
  const key = encryptionKey();
  if (!key) {
    throw new ConflictError(
      "This server cannot store keys yet. The server operator has to set SETTINGS_ENCRYPTION_KEY first.",
    );
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(scope));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `${VERSION}:${iv.toString("base64url")}:${body.toString("base64url")}`;
}

/** Call only where the secret is about to be used. */
export function openSecret(stored: string, scope: string): string {
  const match = SEALED.exec(stored);
  if (!match) return stored;
  const key = encryptionKey();
  if (!key) throw new SecretUnreadableError();
  const body = Buffer.from(match[2], "base64url");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(match[1], "base64url"), {
      authTagLength: TAG_BYTES,
    })
      .setAAD(Buffer.from(scope))
      .setAuthTag(body.subarray(-TAG_BYTES));
    return decipher.update(body.subarray(0, -TAG_BYTES), undefined, "utf8") + decipher.final("utf8");
  } catch {
    throw new SecretUnreadableError();
  }
}

/** The one secret in each setting that holds one. */
const SECRET_FIELDS = new Map([
  ["email", "resendApiKey"],
  ["sms", "authToken"],
  ["ai_assistant", "apiKey"],
]);

export const SECRET_SETTING_KEYS = [...SECRET_FIELDS.keys()];

/** The stored secret of a settings row, or null when the row holds none. */
function settingSecret(settingKey: string, value: string | null) {
  const field = SECRET_FIELDS.get(settingKey);
  if (!field || !value) return null;
  let config: unknown;
  try {
    config = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof config !== "object" || config === null) return null;
  const secret: unknown = Reflect.get(config, field);
  if (typeof secret !== "string" || secret === "") return null;
  return { config, field, secret };
}

/** A settings row's value with its secret sealed, or null when there is nothing to seal. */
export function sealedSettingValue(organizationId: string, settingKey: string, value: string | null): string | null {
  const found = settingSecret(settingKey, value);
  if (!found || isSealed(found.secret)) return null;
  const { config, field, secret } = found;
  return JSON.stringify({ ...config, [field]: sealSecret(secret, secretScope(organizationId, settingKey)) });
}

/** Throws SecretUnreadableError when a row is sealed under another key than this process has. */
export function assertSettingReadable(organizationId: string, settingKey: string, value: string | null): void {
  const found = settingSecret(settingKey, value);
  if (found && isSealed(found.secret)) openSecret(found.secret, secretScope(organizationId, settingKey));
}
