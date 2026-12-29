export const TEXT_LIMITS = { code: 100, name: 200, description: 2000 } as const;

export const ORGANIZATION_NAME_MAX = 100;
export const ORGANIZATION_SLUG_MAX = 64;
/** Lowercase letters, digits and inner hyphens, up to ORGANIZATION_SLUG_MAX characters. */
export const ORGANIZATION_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export const AI_CHAT_MAX_MESSAGES = 20;
export const AI_CHAT_MAX_MESSAGE_CHARS = 4000;
