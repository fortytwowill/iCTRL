import i18n from "@/i18n";
/**
 * The browser half of the password policy.
 *
 * It mirrors `server/lib/password-policy.ts`, which is the enforcing copy. The
 * two must agree: a form that validates more loosely than the API offers the
 * user a password the API then refuses, which is exactly what happened when
 * the reset form (six characters) met the server guard (ten, with mixed case
 * and a digit) and every reset failed with a generic error.
 *
 * There were three different client rules before this module: the sign-in and
 * sign-up forms at six characters, the reset form at six, and
 * ProfileSettings' own private copy at the real policy. Now there is one.
 */

/** Must equal MIN_PASSWORD_LENGTH in server/lib/password-policy.ts. */
export const MIN_PASSWORD_LENGTH = 10;

/**
 * The rule `value` breaks, or null when it satisfies all of them.
 *
 * Applies where the server applies the whole policy: changing a password and
 * resetting one.
 */
export function passwordPolicyBreach(value: string): string | null {
  if (value === "") {
    return i18n.t("auth.newPasswordRequired");
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    return i18n.t("auth.passwordTooShort", { count: MIN_PASSWORD_LENGTH });
  }
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value)) {
    return i18n.t("auth.passwordComplexity");
  }
  return null;
}

/** Whether `value` satisfies the whole policy. */
export function meetsPasswordPolicy(value: string): boolean {
  return passwordPolicyBreach(value) === null;
}

/**
 * The same policy as separate checks, in display order, so a form can tick
 * them off while the user types. The labels avoid the wording of the error
 * messages above: both can be on screen at once.
 */
export const PASSWORD_RULES = [
  { id: "length", label: `${MIN_PASSWORD_LENGTH} or more characters`, met: (value: string) => value.length >= MIN_PASSWORD_LENGTH },
  { id: "lowercase", label: "A lowercase letter", met: (value: string) => /[a-z]/.test(value) },
  { id: "uppercase", label: "An uppercase letter", met: (value: string) => /[A-Z]/.test(value) },
  { id: "number", label: "A number", met: (value: string) => /\d/.test(value) },
] as const;

/**
 * Length only, for sign-up.
 *
 * `emailAndPassword.minPasswordLength` on the Better Auth instance refuses a
 * shorter password at registration, so the form has to agree on the length.
 * The complexity half is deliberately NOT applied here: requiring it at
 * registration is a decision about who may create an account, not a bug fix,
 * and it is recorded as open in MIGRATION_PLAN.md.
 */
export function passwordLengthBreach(value: string): string | null {
  return value.length >= MIN_PASSWORD_LENGTH
    ? null
    : i18n.t("auth.passwordTooShort", { count: MIN_PASSWORD_LENGTH });
}

/**
 * Sign-in only rejects input too short to be a stored password. It must not
 * apply the registration policy: an account created under an older, looser
 * rule would then be unable to sign in. The server decides whether the
 * credentials are right.
 */
const SIGN_IN_MIN_LENGTH = 6;

export function signInPasswordBreach(value: string): string | null {
  return value.length >= SIGN_IN_MIN_LENGTH
    ? null
    : i18n.t("auth.passwordTooShort", { count: SIGN_IN_MIN_LENGTH });
}
