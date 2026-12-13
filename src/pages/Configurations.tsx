import { useTranslation } from "react-i18next";
import { Stack, Text, Title } from "@mantine/core";
import { EmailSettingsCard } from "@/components/settings/EmailSettingsCard";
import { SmsSettingsCard } from "@/components/settings/SmsSettingsCard";
import { AlertSettingsCard } from "@/components/settings/AlertSettingsCard";
import { AIAssistantSettingsCard } from "@/components/settings/AIAssistantSettingsCard";
import { SentrySettingsCard } from "@/components/settings/SentrySettingsCard";

/** Master-admin only (MasterAdminRoute; the endpoints enforce it too). */
export default function Configurations() {
  const { t } = useTranslation();
  return (
    <Stack gap="xl">
      <div>
        <Title order={2}>{t("configuration.title")}</Title>
        <Text c="dimmed">{t("configuration.masterAdminOnly")}</Text>
      </div>
      <EmailSettingsCard />
      <SmsSettingsCard />
      <AlertSettingsCard />
      <AIAssistantSettingsCard />
      <SentrySettingsCard />
    </Stack>
  );
}
