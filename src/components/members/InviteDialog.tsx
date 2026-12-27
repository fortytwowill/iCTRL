import { useState } from "react";
import { Button, Group, Modal, Select, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useInviteMember } from "@/hooks/useMembers";
import { notifyError } from "@/lib/notify";
import type { OrgRole } from "@shared/org-roles";

interface InviteDialogProps {
  opened: boolean;
  onClose: () => void;
}

export function InviteDialog({ opened, onClose }: InviteDialogProps) {
  const { t } = useTranslation();
  const invite = useInviteMember();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("read_only");

  const send = () => {
    if (!email.trim()) {
      notifyError(t("users.enterEmail"));
      return;
    }
    invite.mutate(
      { email, role },
      {
        onSuccess: ({ code }) => {
          const outcome =
            code === "already_pending"
              ? "invitationAlreadyPending"
              : code === "email_failed"
                ? "invitationEmailFailed"
                : "invitationSent";
          notifications.show({
            title: t(`users.${outcome}Title`),
            message: t(`users.${outcome}Message`, { email }),
          });
          setEmail("");
          setRole("read_only");
          onClose();
        },
      },
    );
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("users.inviteNewUserTitle")}>
      <Stack gap="md">
        <TextInput
          label={t("users.emailAddress")}
          placeholder="user@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={invite.isPending}
        />
        <Select
          label={t("users.initialRole")}
          description={t("users.inviteRoleNote")}
          inputWrapperOrder={["label", "input", "description"]}
          value={role}
          onChange={(value) => setRole(value as OrgRole)}
          disabled={invite.isPending}
          data={[
            { value: "read_only", label: t("users.inviteRoleReadOnly") },
            { value: "user", label: t("users.inviteRoleUser") },
            { value: "admin", label: t("users.inviteRoleAdmin") },
          ]}
        />
        <Group justify="end">
          <Button variant="default" onClick={onClose} disabled={invite.isPending}>
            {t("common.cancel")}
          </Button>
          <Button onClick={send} loading={invite.isPending}>
            {t("users.sendInvitation")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
