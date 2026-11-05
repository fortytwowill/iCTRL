import { useAuth } from "@/contexts/AuthContext";

export function useCanWrite() {
  const { isReadOnly } = useAuth();
  return { canWrite: !isReadOnly };
}

/**
 * Organisation-wide configuration — the Projects label, ABC thresholds and the
 * outbound mail provider — is administrator-only on the server. Ordinary
 * members can write stock all day and still get a 403 here, so the controls
 * that save those settings disable on this rather than on canWrite.
 */
export function useCanAdministerOrg() {
  const { isAdmin } = useAuth();
  return { canAdminister: isAdmin };
}
