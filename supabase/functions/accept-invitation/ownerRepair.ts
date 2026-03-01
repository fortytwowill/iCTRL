function normalizeText(value: string | null | undefined) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export type InvitationOwnerRepairPlan = {
  releaseOwner: boolean;
  cleanupOrphanedOrganization: boolean;
  blockingConflict: boolean;
  reason:
    | "not_needed"
    | "not_owner"
    | "multi_member_org"
    | "non_pending_org"
    | "invalid_profile_role"
    | "release_provisional_owner";
};

export function getInvitationOwnerRepairPlan(input: {
  currentOrganizationId?: string | null;
  invitedOrganizationId?: string | null;
  userId: string;
  currentOrgOwnerUserId?: string | null;
  currentOrgProfileCount?: number | null;
  currentOrgSubscriptionStatus?: string | null;
  currentProfileRole?: string | null;
}): InvitationOwnerRepairPlan {
  const currentOrganizationId = normalizeText(input.currentOrganizationId);
  const invitedOrganizationId = normalizeText(input.invitedOrganizationId);

  if (
    !currentOrganizationId ||
    !invitedOrganizationId ||
    currentOrganizationId === invitedOrganizationId
  ) {
    return {
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: false,
      reason: "not_needed",
    };
  }

  if (normalizeText(input.currentOrgOwnerUserId) !== normalizeText(input.userId)) {
    return {
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: false,
      reason: "not_owner",
    };
  }

  if (normalizeText(input.currentProfileRole) !== "master_admin") {
    return {
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: true,
      reason: "invalid_profile_role",
    };
  }

  if ((input.currentOrgProfileCount ?? 0) !== 1) {
    return {
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: true,
      reason: "multi_member_org",
    };
  }

  const subscriptionStatus = normalizeText(input.currentOrgSubscriptionStatus);
  if (subscriptionStatus && subscriptionStatus !== "pending") {
    return {
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: true,
      reason: "non_pending_org",
    };
  }

  return {
    releaseOwner: true,
    cleanupOrphanedOrganization: true,
    blockingConflict: false,
    reason: "release_provisional_owner",
  };
}
