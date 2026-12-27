import type { OrgRole } from "@shared/org-roles";
import { useAuth } from "@/contexts/AuthContext";
import i18n from "@/i18n";
import { api, type InviteResult, type OrganizationInvitation, type OrganizationMember } from "@/lib/api";
import { notifySuccess } from "@/lib/notify";
import { queryKeys } from "@/lib/queryKeys";
import { announce, useOptimisticListMutation } from "@/hooks/useOptimisticListMutation";
import { useOrgQuery } from "@/hooks/useOrgQuery";
import { useSavingMutation } from "@/hooks/useSavingMutation";

export function useMembers() {
  const { isMasterAdmin } = useAuth();
  return useOrgQuery<OrganizationMember[]>(queryKeys.members, "/users", { enabled: isMasterAdmin });
}

export function useInvitations() {
  const { isMasterAdmin } = useAuth();
  return useOrgQuery<OrganizationInvitation[]>(queryKeys.invitations, "/invitations", {
    enabled: isMasterAdmin,
  });
}

/** The caller announces success: `code` says whether the email went out. */
export function useInviteMember() {
  return useSavingMutation<{ email: string; role: OrgRole }, InviteResult>({
    save: ({ email, role }) => api.invitations.create(email, role),
    invalidates: [queryKeys.invitations.all],
  });
}

export function useCancelInvitation() {
  return useSavingMutation({
    save: (invitationId: string) => api.invitations.remove(invitationId),
    invalidates: [queryKeys.invitations.all],
    saved: "users.invitationCancelled",
  });
}

export function useUpdateMemberRole() {
  return useOptimisticListMutation<OrganizationMember, { memberId: string; role: OrgRole }>({
    list: queryKeys.members,
    save: ({ memberId, role }) => api.users.updateRole(memberId, role),
    apply: (rows, { memberId, role }) => rows.map((row) => (row.id === memberId ? { ...row, role } : row)),
    onSaved: announce("users.roleUpdated"),
  });
}

export function useRemoveMember() {
  return useOptimisticListMutation<OrganizationMember, OrganizationMember>({
    list: queryKeys.members,
    save: (member) => api.users.remove(member.id),
    apply: (rows, member) => rows.filter((row) => row.id !== member.id),
    onSaved: (member) =>
      notifySuccess(
        i18n.t("users.userRemovedMessage", { email: member.email }),
        i18n.t("users.userRemovedTitle"),
      ),
  });
}
