export const MIN_PASSWORD_LENGTH = 10;

/** In display order, so a form can tick them off while the user types. */
export const PASSWORD_RULES = [
  { id: "length", met: (value: string) => value.length >= MIN_PASSWORD_LENGTH },
  { id: "lowercase", met: (value: string) => /[a-z]/.test(value) },
  { id: "uppercase", met: (value: string) => /[A-Z]/.test(value) },
  { id: "number", met: (value: string) => /\d/.test(value) },
] as const;

export type PasswordProblem = "required" | "too_short" | "too_simple";

/** The rule a new password breaks, or null. Each side words it. Not for signing in. */
export function passwordProblem(value: string): PasswordProblem | null {
  if (value === "") return "required";
  const broken = PASSWORD_RULES.find((rule) => !rule.met(value));
  if (!broken) return null;
  return broken.id === "length" ? "too_short" : "too_simple";
}
