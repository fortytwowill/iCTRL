import { z } from "zod";

/**
 * The rule Better Auth applies at sign-up, so an address accepted here can also register, and
 * the longest address that mail servers accept (RFC 5321).
 */
export function isEmailAddress(value: string): boolean {
  return value.length <= 254 && z.email().safeParse(value).success;
}

const DISPLAY_NAME_ADDRESS = /^[^<>]*<([^<>]+)>$/;

/** A bare address, or `Name <address>`: the two forms a mail provider accepts. */
export function isUsableFromAddress(from: string): boolean {
  const trimmed = from.trim();
  // It ends up in a mail header: no line breaks or other control characters.
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(trimmed)) return false;
  const bracketed = DISPLAY_NAME_ADDRESS.exec(trimmed);
  return isEmailAddress((bracketed ? bracketed[1] : trimmed).trim());
}

/** International format: a plus sign, then 7 to 15 digits, the first not 0. */
export const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

export const TWILIO_ACCOUNT_SID_PATTERN = /^AC[0-9a-fA-F]{32}$/;
