import { isSealed, openSecret, sealSecret } from "./secret-box.js";

/** Every row the settings table holds for an organisation. */
export type SettingKey = "abcThresholds" | "ai_assistant" | "alerts" | "email" | "projectLabel" | "sentry" | "sms";

/** The one secret in each setting that holds one. A setting missing here is stored readable. */
const SECRET_FIELDS = {
  email: "resendApiKey",
  sms: "authToken",
  ai_assistant: "apiKey",
} as const satisfies Partial<Record<SettingKey, string>>;

export type SecretSettingKey = keyof typeof SECRET_FIELDS;

export const SECRET_SETTING_KEYS = Object.keys(SECRET_FIELDS) as SecretSettingKey[];

/** Ties a sealed value to its organisation and setting, so it cannot be moved to another row. */
const scopeOf = (organizationId: string, key: SecretSettingKey) => `${organizationId}:${key}`;

export function sealSettingSecret(organizationId: string, key: SecretSettingKey, plain: string): string {
  return sealSecret(plain, scopeOf(organizationId, key));
}

/** Call only where the secret is about to be used. */
export function openSettingSecret(organizationId: string, key: SecretSettingKey, stored: string): string {
  return openSecret(stored, scopeOf(organizationId, key));
}

function storedSecret(key: SecretSettingKey, value: string | null) {
  if (!value) return null;
  let config: unknown;
  try {
    config = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof config !== "object" || config === null) return null;
  const field = SECRET_FIELDS[key];
  const secret: unknown = Reflect.get(config, field);
  if (typeof secret !== "string" || secret === "") return null;
  return { config, field, secret };
}

export function sealedSettingValue(organizationId: string, key: SecretSettingKey, value: string | null): string | null {
  const found = storedSecret(key, value);
  if (!found || isSealed(found.secret)) return null;
  const { config, field, secret } = found;
  return JSON.stringify({ ...config, [field]: sealSettingSecret(organizationId, key, secret) });
}

/** Throws SecretUnreadableError when a row is sealed under another key than this process has. */
export function assertSettingReadable(organizationId: string, key: SecretSettingKey, value: string | null): void {
  const found = storedSecret(key, value);
  if (found && isSealed(found.secret)) openSettingSecret(organizationId, key, found.secret);
}
