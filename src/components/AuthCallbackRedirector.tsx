import { Navigate, useLocation } from "react-router-dom";
import { getAuthCallbackType } from "@/lib/authUrls";

/**
 * Normalises a hash-form recovery callback into the query form Login reads.
 *
 * better-auth sends the real reset link as `?token=<token>` on the redirectTo
 * page, so a `#type=recovery` hash only ever arrives from an older mail or a
 * hand-built link. This component used to forward such a hash to
 * `/login?recovery=1` with the hash intact, and nothing on the other side read
 * either one — the token never reached a form. Rewriting it to `?token=` means
 * one shape arrives at Login, whatever sent it.
 */
export function AuthCallbackRedirector() {
  const location = useLocation();

  const isRecoveryCallback = getAuthCallbackType(location.hash) === "recovery";

  if (isRecoveryCallback) {
    const hashToken = new URLSearchParams(location.hash.replace(/^#/, "")).get("token");
    // A recovery callback with no token cannot be completed; say so rather
    // than opening a form whose submit is bound to fail.
    const search = hashToken ? `?token=${encodeURIComponent(hashToken)}` : "?error=INVALID_TOKEN";

    // The hash is dropped on purpose: it is what this branch matches on, so
    // keeping it would redirect forever.
    return <Navigate to={{ pathname: "/login", search, hash: "" }} replace />;
  }

  return null;
}
