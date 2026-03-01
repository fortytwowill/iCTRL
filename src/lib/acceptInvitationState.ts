export interface InvitationCompletionState {
  invitationStatus?: string | null;
  invitedOrganizationId?: string | null;
  profileOrganizationId?: string | null;
  profileFullName?: string | null;
  submittedFullName?: string | null;
}

function normalizeValue(value?: string | null) {
  return value?.trim() ?? "";
}

export function isInvitationCompletionSuccessful(state: InvitationCompletionState) {
  const invitationStatus = normalizeValue(state.invitationStatus).toLowerCase();
  const invitedOrganizationId = normalizeValue(state.invitedOrganizationId);
  const profileOrganizationId = normalizeValue(state.profileOrganizationId);
  const profileFullName = normalizeValue(state.profileFullName);
  const submittedFullName = normalizeValue(state.submittedFullName);

  if (invitationStatus !== "accepted") {
    return false;
  }

  if (!invitedOrganizationId || invitedOrganizationId !== profileOrganizationId) {
    return false;
  }

  if (!profileFullName) {
    return false;
  }

  if (!submittedFullName) {
    return true;
  }

  return profileFullName === submittedFullName;
}
