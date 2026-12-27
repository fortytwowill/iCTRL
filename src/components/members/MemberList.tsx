import type { ReactNode } from "react";
import { Badge, Box, Button, Center, Flex, Group, Loader, Select, Skeleton, Stack, Text } from "@mantine/core";
import { Clock, Crown, Shield, Trash2, User } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageNavigation } from "@/components/common/ListPaginationControls";
import { LoadError } from "@/components/common/LoadError";
import { usePagination } from "@/components/common/usePagination";
import { formatDay, ListHeading } from "@/components/members/ListHeading";
import { ROLE_LABEL_KEYS } from "@/components/roleLabels";
import surfaces from "@/components/ui/surfaces.module.css";
import { useAuth } from "@/contexts/AuthContext";
import { useMembers, useRemoveMember, useUpdateMemberRole } from "@/hooks/useMembers";
import type { OrganizationMember } from "@/lib/api";
import { ASSIGNABLE_ORG_ROLES, toOrgRole, type OrgRole } from "@shared/org-roles";

const ROLE_BADGES: Record<OrgRole, { icon: ReactNode; color: string }> = {
  master_admin: { icon: <Crown size={12} />, color: "yellow" },
  admin: { icon: <Shield size={12} />, color: "blue" },
  user: { icon: <User size={12} />, color: "green" },
  read_only: { icon: <Clock size={12} />, color: "gray" },
};

export function MemberList() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data: members = [], isLoading, isError, refetch } = useMembers();
  const updateRole = useUpdateMemberRole();
  const removeMember = useRemoveMember();
  const { pageItems, sizeProps, navigationProps } = usePagination(members);
  const confirm = useConfirmDialog();

  const askRemove = (member: OrganizationMember) =>
    confirm.ask({
      title: t("users.removeUserTitle"),
      message: t("users.removeUserMessage", { name: member.full_name || member.email }),
      confirmLabel: t("users.remove"),
      cancelLabel: t("users.goBack"),
      onConfirm: () => removeMember.mutate(member),
    });

  return (
    <Stack gap="sm">
      <ListHeading title={t("users.organizationUsers")} sizeProps={sizeProps} />
      {isLoading ? (
        <Stack gap="sm">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} height={80} width="100%" />
          ))}
        </Stack>
      ) : isError ? (
        <LoadError message={t("users.loadFailed")} onRetry={() => refetch()} />
      ) : members.length === 0 ? (
        <Text ta="center" py="xl" c="dimmed">
          {t("users.noUsersFound")}
        </Text>
      ) : (
        <Stack gap="sm">
          {pageItems.map((member) => {
            const removing = removeMember.isPending && removeMember.variables.id === member.id;
            const updating = updateRole.isPending && updateRole.variables.memberId === member.id;
            return (
              <MemberRow
                key={member.id}
                member={member}
                // `id` is the membership row; the person is `user_id`.
                isCurrentUser={member.user_id === user?.id}
                removing={removing}
                busy={removing || updating}
                onRoleChange={(role) => updateRole.mutate({ memberId: member.id, role })}
                onRemove={() => askRemove(member)}
              />
            );
          })}
          <PageNavigation {...navigationProps} itemLabel={t("users.usersCount")} />
        </Stack>
      )}
      {confirm.dialog}
    </Stack>
  );
}

interface MemberRowProps {
  member: OrganizationMember;
  isCurrentUser: boolean;
  removing: boolean;
  busy: boolean;
  onRoleChange: (role: OrgRole) => void;
  onRemove: () => void;
}

function MemberRow({ member, isCurrentUser, removing, busy, onRoleChange, onRemove }: MemberRowProps) {
  const { t, i18n } = useTranslation();
  const { canWrite } = useAuth();
  const role = toOrgRole(member.role);
  const { icon, color } = ROLE_BADGES[role];

  return (
    <Flex
      direction={{ base: "column", sm: "row" }}
      gap="sm"
      align={{ base: "stretch", sm: "flex-start" }}
      justify="space-between"
      p="md"
      bg="var(--mantine-color-body)"
      style={{
        border: "1px solid var(--mantine-color-default-border)",
        borderRadius: "var(--mantine-radius-md)",
      }}
    >
      <Group gap="sm" miw={0}>
        <Center w={40} h={40} style={{ borderRadius: "50%", background: "var(--mantine-primary-color-light)" }}>
          {icon}
        </Center>
        <Box miw={0}>
          <Group gap="xs">
            <Text fw={500} style={{ wordBreak: "break-word" }}>
              {member.full_name || t("users.unknown")}
            </Text>
            {isCurrentUser && (
              <Badge variant="outline" size="xs">
                {t("users.you")}
              </Badge>
            )}
          </Group>
          <Text size="sm" c="dimmed" style={{ wordBreak: "break-all" }}>
            {member.email}
          </Text>
          <Text size="xs" c="dimmed">
            {t("users.joined")} {formatDay(member.created_at, i18n.language)}
          </Text>
        </Box>
      </Group>

      <Flex
        direction={{ base: "column", sm: "row" }}
        gap="xs"
        align={{ base: "stretch", sm: "center" }}
        w={{ base: "100%", sm: "auto" }}
      >
        <Badge color={color} w="fit-content">
          {icon}
          <span style={{ marginLeft: 4 }}>{t(ROLE_LABEL_KEYS[role])}</span>
        </Badge>

        {!isCurrentUser && role !== "master_admin" && (
          <>
            <Select
              aria-label={`${t("users.role")}: ${member.full_name || member.email}`}
              value={role}
              onChange={(value) => onRoleChange(value as OrgRole)}
              disabled={busy || !canWrite}
              w={{ base: "100%", sm: 128 }}
              data={ASSIGNABLE_ORG_ROLES.map((option) => ({ value: option, label: t(ROLE_LABEL_KEYS[option]) }))}
            />
            <Button
              variant="light"
              color="red"
              size="xs"
              w={{ base: "100%", sm: "auto" }}
              onClick={onRemove}
              className={surfaces.touchTarget}
              disabled={busy || !canWrite}
            >
              {removing ? <Loader size={16} /> : <Trash2 size={16} />}
              {t("users.remove")}
            </Button>
          </>
        )}
      </Flex>
    </Flex>
  );
}
