import type { Session } from "@supabase/supabase-js";

function normalizeValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function doesSessionMatchInvitation(
  session: Session | null | undefined,
  invitationToken?: string | null,
  callbackAccessToken?: string | null
) {
  if (!session) {
    return false;
  }

  const normalizedInvitationToken = normalizeValue(invitationToken);
  const sessionInvitationToken = normalizeValue(session.user.user_metadata?.invitation_token);
  if (
    normalizedInvitationToken &&
    sessionInvitationToken &&
    normalizedInvitationToken === sessionInvitationToken
  ) {
    return true;
  }

  const normalizedCallbackAccessToken = normalizeValue(callbackAccessToken);
  if (normalizedCallbackAccessToken && session.access_token === normalizedCallbackAccessToken) {
    return true;
  }

  return false;
}
