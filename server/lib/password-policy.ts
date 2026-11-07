/**
 * The product's password policy, in a module with no imports.
 *
 * It lives apart from both consumers on purpose. `server/routes/auth.ts`
 * applies it as Express middleware ahead of Better Auth's own handlers, and
 * `server/src/auth/index.ts` needs the minimum length for the Better Auth
 * instance itself. Having the auth instance import the router pulled express
 * and the database handle into it, which broke the auth module's own unit
 * tests; having the router import the auth instance would be a cycle. A
 * side-effect-free module is the only arrangement both can share.
 *
 * The browser half is `meetsPasswordRequirements` in
 * src/pages/ProfileSettings.tsx. The two must agree, or the form offers a
 * password the API refuses.
 */

export const MIN_PASSWORD_LENGTH = 10;

/** The rule `value` breaks, or null when it satisfies all of them. */
export function passwordPolicyBreach(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') {
    return 'A new password is required.';
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value)) {
    return 'Password must include at least one uppercase letter, one lowercase letter, and one number.';
  }
  return null;
}
