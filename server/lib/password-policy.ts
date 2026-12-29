import { MIN_PASSWORD_LENGTH, passwordProblem, type PasswordProblem } from "../../shared/password.js";

const REFUSAL: Record<PasswordProblem, string> = {
  required: "A new password is required.",
  too_short: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  too_simple: "Password must include at least one uppercase letter, one lowercase letter, and one number.",
};

export function passwordPolicyBreach(value: unknown): string | null {
  const problem = passwordProblem(typeof value === "string" ? value : "");
  return problem && REFUSAL[problem];
}
