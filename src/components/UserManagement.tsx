import { useState, useEffect, useMemo } from "react";
import { Users, Crown, Shield, User, AlertCircle, Mail, X, Clock, Trash2 } from "lucide-react";
import { toUserRole, useAuth, UserRole } from "@/contexts/AuthContext";
import type { OrganizationInvitation, OrganizationMember } from "@/lib/api";
import {
  Button,
  Card,
  Select,
  Badge,
  Skeleton,
  TextInput,
  Modal,
  Group,
  Stack,
  Text,
  Divider,
  Alert,
  Avatar,
  ActionIcon,
  Flex,
  Box,
  Center,
  Loader,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { useTranslation } from "react-i18next";
import { useCanWrite } from "@/hooks/useCanWrite";
import { LoadError } from "@/components/common/LoadError";
import surfaces from "@/components/ui/surfaces.module.css";

const roleLabels: Record<UserRole, { labelKey: string; icon: React.ReactNode; color: string }> = {
  master_admin: { labelKey: "users.roleMasterAdmin", icon: <Crown size={12} />, color: "yellow" },
  admin: { labelKey: "users.roleAdmin", icon: <Shield size={12} />, color: "blue" },
  user: { labelKey: "users.roleUser", icon: <User size={12} />, color: "green" },
  read_only: { labelKey: "users.roleReadOnly", icon: <Clock size={12} />, color: "gray" },
};

const editableRoles: UserRole[] = ["admin", "user", "read_only"];

export default function UserManagement() {
  const { t, i18n } = useTranslation();
  const {
    fetchOrganizationUsers,
    updateUserRole,
    removeUser,
    user,
    isMasterAdmin,
    inviteUser,
    fetchOrganizationInvitations,
    deleteInvitation,
  } = useAuth();
  const { canWrite } = useCanWrite();
  const [users, setUsers] = useState<OrganizationMember[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [usersFailed, setUsersFailed] = useState(false);
  const [invitationsFailed, setInvitationsFailed] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    run: () => void;
  } | null>(null);
  // The copy outlives the dialog: closing animates the same content out, and a
  // null payload mid-transition blanked the title and the button label.
  const [confirmOpen, setConfirmOpen] = useState(false);

  const askConfirm = (payload: { title: string; message: string; confirmLabel: string; run: () => void }) => {
    setPendingConfirm(payload);
    setConfirmOpen(true);
  };

  // Invitation dialog state
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("read_only");
  const [isInviting, setIsInviting] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [invitationsPage, setInvitationsPage] = useState(1);
  const [invitationsPageSize, setInvitationsPageSize] = useState(DEFAULT_PAGE_SIZE);

  // Members whose address had a pending invitation used to be filtered out of
  // this list so that one seat was not counted twice. It hid real people: a
  // four-member organization rendered three as soon as somebody was invited at
  // an address that already belonged to a member. The server now refuses that
  // invitation with 409 already_member, so a pending invitation can no longer
  // name a member and there is nothing left to deduplicate.
  const totalUsers = users.length;
  const userTotalPages = Math.max(1, Math.ceil(totalUsers / usersPageSize));
  const paginatedUsers = useMemo(() => {
    const start = (usersPage - 1) * usersPageSize;
    return users.slice(start, start + usersPageSize);
  }, [users, usersPage, usersPageSize]);

  const totalInvitations = invitations.length;
  const invitationTotalPages = Math.max(1, Math.ceil(totalInvitations / invitationsPageSize));
  const paginatedInvitations = useMemo(() => {
    const start = (invitationsPage - 1) * invitationsPageSize;
    return invitations.slice(start, start + invitationsPageSize);
  }, [invitations, invitationsPage, invitationsPageSize]);

  useEffect(() => {
    loadUsers();
    loadInvitations();
  }, []);

  useEffect(() => {
    setUsersPage((prev) => Math.min(prev, userTotalPages));
  }, [userTotalPages]);

  useEffect(() => {
    setInvitationsPage((prev) => Math.min(prev, invitationTotalPages));
  }, [invitationTotalPages]);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      setUsers(await fetchOrganizationUsers());
      setUsersFailed(false);
    } catch {
      setUsersFailed(true);
    }
    setIsLoading(false);
  };

  const loadInvitations = async () => {
    try {
      setInvitations(await fetchOrganizationInvitations());
      setInvitationsFailed(false);
    } catch {
      setInvitationsFailed(true);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim()) {
      notifications.show({ title: t("users.errorTitle"), message: t("users.enterEmail"), color: "red" });
      return;
    }

    setIsInviting(true);
    const { error, code } = await inviteUser(inviteEmail, inviteRole);

    if (code === "already_pending") {
      notifications.show({
        title: t("users.invitationAlreadyPendingTitle"),
        message: t("users.invitationAlreadyPendingMessage", { email: inviteEmail }),
      });
      setInviteDialogOpen(false);
      await loadInvitations();
    } else if (code === "email_failed") {
      notifications.show({
        title: t("users.invitationEmailFailedTitle"),
        message: t("users.invitationEmailFailedMessage", { email: inviteEmail }),
      });
      setInviteEmail("");
      setInviteRole("read_only");
      setInviteDialogOpen(false);
      await loadInvitations();
    } else if (error) {
      notifications.show({ title: t("users.errorTitle"), message: error.message, color: "red" });
    } else {
      notifications.show({
        title: t("users.invitationSentTitle"),
        message: t("users.invitationSentMessage", { email: inviteEmail }),
      });
      setInviteEmail("");
      setInviteRole("read_only");
      setInviteDialogOpen(false);
      await loadInvitations();
    }

    setIsInviting(false);
  };

  const handleCancelInvitation = async (invitationId: string) => {
    const { error } = await deleteInvitation(invitationId);

    if (error) {
      notifications.show({ title: t("users.errorTitle"), message: error.message, color: "red" });
    } else {
      notifications.show({ title: t("users.successTitle"), message: t("users.invitationCancelled") });
      await loadInvitations();
    }
  };

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    setUpdatingId(userId);
    const previous = users;
    // The row flips before the request resolves; a refusal restores it with the
    // server's reason instead of waiting for the refetch to contradict it.
    setUsers((rows) => rows.map((row) => (row.id === userId ? { ...row, role: newRole } : row)));
    const { error } = await updateUserRole(userId, newRole);

    if (error) {
      setUsers(previous);
      notifications.show({ title: t("users.errorTitle"), message: error.message, color: "red" });
    } else {
      notifications.show({ title: t("users.successTitle"), message: t("users.roleUpdated") });
    }

    setUpdatingId(null);
  };

  const removeUserNow = async (orgUser: OrganizationMember) => {
    setRemovingId(orgUser.id);
    const previous = users;
    // The row leaves the list immediately; a refusal puts it back with the
    // reason instead of a refetch contradicting the confirm dialog.
    setUsers((rows) => rows.filter((row) => row.id !== orgUser.id));
    const { error } = await removeUser(orgUser.id);

    if (error) {
      setUsers(previous);
      notifications.show({ title: t("users.errorTitle"), message: error.message, color: "red" });
    } else {
      notifications.show({
        title: t("users.userRemovedTitle"),
        message: t("users.userRemovedMessage", { email: orgUser.email }),
      });
    }

    setRemovingId(null);
  };

  const handleRemoveUser = (orgUser: OrganizationMember) => {
    // `id` is the membership row, not the person. Comparing it to the signed-in
    // user's id never matched, so this guard never fired.
    if (orgUser.user_id === user?.id) {
      notifications.show({
        title: t("users.actionBlockedTitle"),
        message: t("users.cannotRemoveSelf"),
        color: "red",
      });
      return;
    }

    askConfirm({
      title: t("users.removeUserTitle"),
      message: t("users.removeUserMessage", { name: orgUser.full_name || orgUser.email }),
      confirmLabel: t("users.remove"),
      run: () => void removeUserNow(orgUser),
    });
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(i18n.language, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  if (!isMasterAdmin) {
    return (
      <Card variant="glass">
        <Group
          gap="xs"
          p="md"
          bg="var(--mantine-color-default-hover)"
          style={{ borderRadius: "var(--mantine-radius-md)" }}
        >
          <AlertCircle size={20} color="var(--mantine-color-dimmed)" />
          <Text size="sm" c="dimmed">
            {t("users.masterAdminOnly")}
          </Text>
        </Group>
      </Card>
    );
  }

  return (
    <Card variant="glass">
      <Flex
        direction={{ base: "column", sm: "row" }}
        gap="sm"
        align={{ base: "stretch", sm: "center" }}
        justify="space-between"
        p="lg"
        pb={0}
      >
        <Group gap="xs">
          <Users size={20} color="var(--mantine-primary-color-filled)" />
          <Text fw={700} size="lg">
            {t("users.title")}
          </Text>
        </Group>
        <Button
          size="sm"
          w={{ base: "100%", sm: "auto" }}
          disabled={!canWrite}
          onClick={() => setInviteDialogOpen(true)}
        >
          <Mail size={16} style={{ marginRight: 8 }} />
          {t("users.inviteUser")}
        </Button>
      </Flex>
      <Box px="lg" pb="lg">
        <Text size="sm" c="dimmed">
          {t("users.masterAdminNotice")}
        </Text>
      </Box>
      <Divider />
      <Stack gap="lg" p="lg">
        {invitationsFailed && (
          <LoadError message={t("users.invitationsLoadFailed")} onRetry={loadInvitations} />
        )}
        {!invitationsFailed && invitations.length > 0 && (
          <Stack gap="sm">
            <Flex
              direction={{ base: "column", sm: "row" }}
              gap="sm"
              align={{ base: "stretch", sm: "center" }}
              justify="space-between"
            >
              <Text size="sm" fw={500} c="dimmed">
                {t("users.pendingInvitations")}
              </Text>
              <PageSizeSelector
                justify="flex-end"
                pageSize={invitationsPageSize}
                onPageSizeChange={(size) => {
                  setInvitationsPageSize(size);
                  setInvitationsPage(1);
                }}
              />
            </Flex>
            {paginatedInvitations.map((invitation) => (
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
                      {t("users.role")}:{" "}
                      {roleLabels[invitation.role as UserRole]
                        ? t(roleLabels[invitation.role as UserRole].labelKey)
                        : invitation.role}{" "}
                      • {t("users.expires")}: {formatDate(invitation.expires_at)}
                    </Text>
                  </Box>
                </Group>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={() =>
                    askConfirm({
                      title: t("users.cancelInvitationTitle"),
                      message: t("users.cancelInvitationMessage", { email: invitation.email }),
                      confirmLabel: t("users.cancelInvitationTitle"),
                      run: () => void handleCancelInvitation(invitation.id),
                    })
                  }
                  title={t("users.cancelInvitationTitle")}
                  aria-label={t("users.cancelInvitationFor", { email: invitation.email })}
                  className={surfaces.touchTarget}
                  disabled={!canWrite}
                >
                  <X size={16} />
                </ActionIcon>
              </Flex>
            ))}
            <PageNavigation
              totalItems={totalInvitations}
              page={invitationsPage}
              pageSize={invitationsPageSize}
              onPageChange={setInvitationsPage}
              itemLabel={t("users.invitations")}
            />
          </Stack>
        )}

        <Stack gap="sm">
          <Flex
            direction={{ base: "column", sm: "row" }}
            gap="sm"
            align={{ base: "stretch", sm: "center" }}
            justify="space-between"
          >
            <Text size="sm" fw={500} c="dimmed">
              {t("users.organizationUsers")}
            </Text>
            <PageSizeSelector
              justify="flex-end"
              pageSize={usersPageSize}
              onPageSizeChange={(size) => {
                setUsersPageSize(size);
                setUsersPage(1);
              }}
            />
          </Flex>
          {isLoading ? (
            <Stack gap="sm">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} height={80} width="100%" />
              ))}
            </Stack>
          ) : usersFailed ? (
            <LoadError message={t("users.loadFailed")} onRetry={loadUsers} />
          ) : users.length === 0 ? (
            <Text ta="center" py="xl" c="dimmed">
              {t("users.noUsersFound")}
            </Text>
          ) : (
            <Stack gap="sm">
              {paginatedUsers.map((orgUser) => {
                // Membership id vs user id: see handleRemoveUser.
                const isCurrentUser = orgUser.user_id === user?.id;
                const role = toUserRole(orgUser.role);
                const roleInfo = roleLabels[role];
                const canEditRole = !isCurrentUser && role !== "master_admin";

                return (
                  <Flex
                    key={orgUser.id}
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
                      <Center
                        w={40}
                        h={40}
                        style={{ borderRadius: "50%", background: "var(--mantine-primary-color-light)" }}
                      >
                        {roleInfo.icon}
                      </Center>
                      <Box miw={0}>
                        <Group gap="xs">
                          <Text fw={500} style={{ wordBreak: "break-word" }}>
                            {orgUser.full_name || t("users.unknown")}
                          </Text>
                          {isCurrentUser && (
                            <Badge variant="outline" size="xs">
                              {t("users.you")}
                            </Badge>
                          )}
                        </Group>
                        <Text size="sm" c="dimmed" style={{ wordBreak: "break-all" }}>
                          {orgUser.email}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {t("users.joined")} {formatDate(orgUser.created_at)}
                        </Text>
                      </Box>
                    </Group>

                    <Flex
                      direction={{ base: "column", sm: "row" }}
                      gap="xs"
                      align={{ base: "stretch", sm: "center" }}
                      w={{ base: "100%", sm: "auto" }}
                    >
                      <Badge color={roleInfo.color} w="fit-content">
                        {roleInfo.icon}
                        <span style={{ marginLeft: 4 }}>{t(roleInfo.labelKey)}</span>
                      </Badge>

                      {canEditRole && (
                        <>
                          <Select
                            value={role}
                            // Mantine's Select deselects when the option already chosen is
                            // clicked, which sent null through the cast below and on to
                            // PATCH /api/users/:id/role as `{"role":null}`.
                            allowDeselect={false}
                            onChange={(value) => handleRoleChange(orgUser.id, value as UserRole)}
                            disabled={updatingId === orgUser.id || removingId === orgUser.id || !canWrite}
                            w={{ base: "100%", sm: 128 }}
                            data={editableRoles.map((editable) => ({
                              value: editable,
                              label: t(roleLabels[editable].labelKey),
                            }))}
                          />
                          <Button
                            variant="light"
                            color="red"
                            size="xs"
                            w={{ base: "100%", sm: "auto" }}
                            onClick={() => handleRemoveUser(orgUser)}
                            className={surfaces.touchTarget}
                            disabled={removingId === orgUser.id || updatingId === orgUser.id || !canWrite}
                          >
                            {removingId === orgUser.id ? <Loader size={16} /> : <Trash2 size={16} />}
                            {t("users.remove")}
                          </Button>
                        </>
                      )}
                    </Flex>
                  </Flex>
                );
              })}
              <PageNavigation
                totalItems={totalUsers}
                page={usersPage}
                pageSize={usersPageSize}
                onPageChange={setUsersPage}
                itemLabel={t("users.usersCount")}
              />
            </Stack>
          )}
        </Stack>
      </Stack>

      <Modal
        opened={inviteDialogOpen}
        onClose={() => setInviteDialogOpen(false)}
        title={t("users.inviteNewUserTitle")}
      >
        <Stack gap="md">
          <TextInput
            label={t("users.emailAddress")}
            placeholder="user@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            disabled={isInviting}
          />
          <Stack gap="xs">
            <Text size="sm" fw={500}>
              {t("users.initialRole")}
            </Text>
            <Select
              value={inviteRole}
              // Without this, clicking the highlighted default option cleared the
              // role: POST /api/invitations answered 400 "Role must be one of:
              // admin, user, read_only" and the modal stayed open. That was the
              // default-role path, so it was the most common invitation of all.
              allowDeselect={false}
              onChange={(value) => setInviteRole(value as UserRole)}
              disabled={isInviting}
              data={[
                { value: "read_only", label: t("users.inviteRoleReadOnly") },
                { value: "user", label: t("users.inviteRoleUser") },
                { value: "admin", label: t("users.inviteRoleAdmin") },
              ]}
            />
            <Text size="xs" c="dimmed">
              {t("users.inviteRoleNote")}
            </Text>
          </Stack>
          <Group justify="end">
            <Button variant="default" onClick={() => setInviteDialogOpen(false)} disabled={isInviting}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleInvite} loading={isInviting}>
              {t("users.sendInvitation")}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={pendingConfirm?.title}
        variant="sheet"
      >
        <Stack gap="md">
          <Text>{pendingConfirm?.message}</Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setConfirmOpen(false)}>
              {t("users.goBack")}
            </Button>
            <Button
              color="red"
              onClick={() => {
                pendingConfirm?.run();
                setConfirmOpen(false);
              }}
            >
              {pendingConfirm?.confirmLabel}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}
