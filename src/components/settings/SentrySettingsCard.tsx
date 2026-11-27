import { useEffect, useState } from "react";
import { Bug, Save } from "lucide-react";
import { Button, Card, Group, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useSentrySettings, useUpdateSentrySettings } from "@/hooks/useSentrySettings";
import { SENTRY_DSN_RULE, isUsableSentryDsn } from "@/lib/errorReportingRules";

/**
 * The organisation's Sentry project for error reports. Rendered only on the master-admin
 * route; the server enforces the role and re-checks the DSN. A DSN is not a secret, so
 * unlike the keys in the other cards it is shown again after saving.
 */
export function SentrySettingsCard() {
  const { data: config, isLoading } = useSentrySettings();
  const updateSettings = useUpdateSentrySettings();

  const [dsn, setDsn] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!config || touched) return;
    setDsn(config.dsn);
  }, [config, touched]);

  const value = dsn.trim();
  const problem = value === "" || isUsableSentryDsn(value) ? null : SENTRY_DSN_RULE;

  const handleSave = () => {
    if (problem || !config) return;
    if (value === config.dsn) {
      notifications.show({ message: "Nothing to save.", color: "gray" });
      return;
    }
    updateSettings.mutate({ dsn: value }, { onSuccess: () => setTouched(false) });
  };

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Bug size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>Error reporting (Sentry)</Text>
        </Group>
        <Text size="sm" c="dimmed" mt={4}>
          Sends this organization's application errors to a Sentry project you control. Email
          addresses, phone numbers and link tokens are removed before anything is sent.
        </Text>
      </Card.Section>

      <Stack p="md" gap="md">
        <TextInput
          label="Sentry DSN"
          description="Create a project at sentry.io or on your own Sentry server, then paste its DSN (Project Settings, Client Keys). Leave it empty to turn error reporting off."
          placeholder="https://publickey@o0.ingest.sentry.io/0"
          value={dsn}
          onChange={(e) => {
            setDsn(e.currentTarget.value);
            setTouched(true);
          }}
          error={problem}
          disabled={isLoading}
          autoComplete="off"
        />

        <Group justify="flex-end">
          <Button
            onClick={handleSave}
            loading={updateSettings.isPending}
            disabled={problem !== null}
            leftSection={<Save size={16} />}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
