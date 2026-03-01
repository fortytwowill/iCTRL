import { describe, expect, it } from "vitest";
import { getInvitationOwnerRepairPlan } from "../../supabase/functions/accept-invitation/ownerRepair";

describe("getInvitationOwnerRepairPlan", () => {
  it("releases a provisional pending owner org for invited users", () => {
    expect(
      getInvitationOwnerRepairPlan({
        currentOrganizationId: "org-current",
        invitedOrganizationId: "org-invite",
        userId: "user-1",
        currentOrgOwnerUserId: "user-1",
        currentOrgProfileCount: 1,
        currentOrgSubscriptionStatus: "pending",
        currentProfileRole: "master_admin",
      })
    ).toEqual({
      releaseOwner: true,
      cleanupOrphanedOrganization: true,
      blockingConflict: false,
      reason: "release_provisional_owner",
    });
  });

  it("blocks automatic transfer when the current org has multiple members", () => {
    expect(
      getInvitationOwnerRepairPlan({
        currentOrganizationId: "org-current",
        invitedOrganizationId: "org-invite",
        userId: "user-1",
        currentOrgOwnerUserId: "user-1",
        currentOrgProfileCount: 2,
        currentOrgSubscriptionStatus: "pending",
        currentProfileRole: "master_admin",
      })
    ).toEqual({
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: true,
      reason: "multi_member_org",
    });
  });

  it("blocks automatic transfer when the current org is not provisional", () => {
    expect(
      getInvitationOwnerRepairPlan({
        currentOrganizationId: "org-current",
        invitedOrganizationId: "org-invite",
        userId: "user-1",
        currentOrgOwnerUserId: "user-1",
        currentOrgProfileCount: 1,
        currentOrgSubscriptionStatus: "active",
        currentProfileRole: "master_admin",
      })
    ).toEqual({
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: true,
      reason: "non_pending_org",
    });
  });

  it("does nothing when the profile is already in the invited organization", () => {
    expect(
      getInvitationOwnerRepairPlan({
        currentOrganizationId: "org-invite",
        invitedOrganizationId: "org-invite",
        userId: "user-1",
        currentOrgOwnerUserId: "user-1",
        currentOrgProfileCount: 1,
        currentOrgSubscriptionStatus: "pending",
        currentProfileRole: "master_admin",
      })
    ).toEqual({
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: false,
      reason: "not_needed",
    });
  });

  it("does not intervene when the user is not the current org owner", () => {
    expect(
      getInvitationOwnerRepairPlan({
        currentOrganizationId: "org-current",
        invitedOrganizationId: "org-invite",
        userId: "user-1",
        currentOrgOwnerUserId: "user-2",
        currentOrgProfileCount: 1,
        currentOrgSubscriptionStatus: "pending",
        currentProfileRole: "admin",
      })
    ).toEqual({
      releaseOwner: false,
      cleanupOrphanedOrganization: false,
      blockingConflict: false,
      reason: "not_owner",
    });
  });
});
