import { ActionIcon, Box, Center, Flex, Group, Stack, Text } from "@mantine/core";
import { Mail, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageNavigation } from "@/components/common/ListPaginationControls";
import { LoadError } from "@/components/common/LoadError";
import { usePagination } from "@/components/common/usePagination";
import { formatDay, ListHeading } from "@/components/members/ListHeading";
import { ROLE_LABEL_KEYS } from "@/components/roleLabels";
import surfaces from "@/components/ui/surfaces.module.css";
import { useAuth } from "@/contexts/AuthContext";
import { useCancelInvitation, useInvitations } from "@/hooks/useMembers";
import type { OrganizationInvitation } from "@/lib/api";
import { toOrgRole } from "@shared/org-roles";

export function InvitationList() {
  const { t, i18n } = useTranslation();
  const { canWrite } = useAuth();
  const { data: invitations = [], isError, refetch } = useInvitations();
  const cancelInvitation = useCancelInvitation();
  const { pageItems, sizeProps, navigationProps } = usePagination(invitations);
  const confirm = useConfirmDialog();

  if (isError) return <LoadError message={t("users.invitationsLoadFailed")} onRetry={() => refetch()} />;

  const askCancel = ({ id, email }: OrganizationInvitation) =>
    confirm.ask({
      title: t("users.cancelInvitationTitle"),
      message: t("users.cancelInvitationMessage", { email }),
      confirmLabel: t("users.cancelInvitationTitle"),
      cancelLabel: t("users.goBack"),
      onConfirm: () => cancelInvitation.mutate(id),
    });

  return (
    <>
      {invitations.length > 0 && (
        <Stack gap="sm">
          <ListHeading title={t("users.pendingInvitations")} sizeProps={sizeProps} />
          {pageItems.map((invitation) => (
            <Flex
              key={invitation.id}
              direction={{ base: "column", sm: "row" }}
              gap="sm"
              align={{ base: "stretch", sm: "center" }}
              justify="space-between"
              p="sm"
              bg="var(--mantine-color-default-hover)"
              style={{
                border: "1px solid var(--mantine-color-default-border)",
                borderRadius: "var(--mantine-radius-md)",
              }}
            >
              <Group gap="sm" miw={0}>
                <Center
                  w={32}
                  h={32}
                  style={{ borderRadius: "50%", background: "var(--mantine-color-yellow-light)" }}
                >
                  <Mail size={16} color="var(--mantine-color-yellow-filled)" />
                </Center>
                <Box miw={0}>
                  <Text fw={500} size="sm" style={{ wordBreak: "break-all" }}>
                    {invitation.email}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t("users.role")}: {t(ROLE_LABEL_KEYS[toOrgRole(invitation.role)])} • {t("users.expires")}:{" "}
                    {formatDay(invitation.expires_at, i18n.language)}
                  </Text>
                </Box>
              </Group>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => askCancel(invitation)}
                title={t("users.cancelInvitationTitle")}
                aria-label={t("users.cancelInvitationFor", { email: invitation.email })}
                className={surfaces.touchTarget}
                disabled={!canWrite}
              >
                <X size={16} />
              </ActionIcon>
            </Flex>
          ))}
          <PageNavigation {...navigationProps} itemLabel={t("users.invitations")} />
        </Stack>
      )}
      {confirm.dialog}
    </>
  );
}
