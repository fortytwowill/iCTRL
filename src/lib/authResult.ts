import i18n from "@/i18n";

interface AuthResult<T> {
  data?: T;
  error?: { code?: string; message?: string } | null;
}

/**
 * The better-auth client resolves with `{ data, error }` on a refusal instead of
 * throwing, so an ignored result reads as success. Every call goes through here.
 */
export function unwrapAuth<T>({ data, error }: AuthResult<T>, fallback: string): T {
  if (!error) return data as T;
  throw new Error(
    error.code === "EMAIL_NOT_VERIFIED" ? i18n.t("auth.emailNotVerified") : error.message || fallback,
  );
}
