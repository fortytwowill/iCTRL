import { useState } from "react";
import { AlertCircle, Mail, Users } from "lucide-react";
import { Box, Button, Card, Divider, Flex, Group, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { InvitationList } from "@/components/members/InvitationList";
import { InviteDialog } from "@/components/members/InviteDialog";
import { MemberList } from "@/components/members/MemberList";
import { useAuth } from "@/contexts/AuthContext";

export default function UserManagement() {
  const { t } = useTranslation();
  const { isMasterAdmin, canWrite } = useAuth();
  const [inviteOpen, setInviteOpen] = useState(false);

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
          onClick={() => setInviteOpen(true)}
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
        <InvitationList />
        <MemberList />
      </Stack>
      <InviteDialog opened={inviteOpen} onClose={() => setInviteOpen(false)} />
    </Card>
  );
}
