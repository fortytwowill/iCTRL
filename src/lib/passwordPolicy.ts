import { MIN_PASSWORD_LENGTH, passwordProblem } from "@shared/password";
import i18n from "@/i18n";

export function passwordPolicyBreach(value: string): string | null {
  switch (passwordProblem(value)) {
    case "required":
      return i18n.t("auth.newPasswordRequired");
    case "too_short":
      return i18n.t("auth.passwordTooShort", { count: MIN_PASSWORD_LENGTH });
    case "too_simple":
      return i18n.t("auth.passwordComplexity");
    default:
      return null;
  }
}

/**
 * Sign-in only rejects input too short to be a stored password. It must not
 * apply the policy for new passwords: an account created under an older, looser
 * rule would then be unable to sign in.
 */
const SIGN_IN_MIN_LENGTH = 6;

export function signInPasswordBreach(value: string): string | null {
  return value.length >= SIGN_IN_MIN_LENGTH
    ? null
    : i18n.t("auth.passwordTooShort", { count: SIGN_IN_MIN_LENGTH });
}
