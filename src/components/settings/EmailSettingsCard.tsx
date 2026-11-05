import { useEffect, useState } from "react";
import { Mail, Save } from "lucide-react";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useEmailSettings, useUpdateEmailSettings } from "@/hooks/useInventory";
import { useCanAdministerOrg } from "@/hooks/useCanWrite";

/**
 * Outbound email configuration.
 *
 * The key is entered here rather than baked into the deployment because a
 * self-hosted install is handed over as an image: the operator who runs it is
 * not the person who built it, and should not have to edit a compose file to
 * make sign-in links work.
 *
 * In development nothing needs to be entered at all — SMTP_URL points at the
 * local Mailpit catcher and the server prefers a saved key only when one
 * exists.
 */
export function EmailSettingsCard() {
  const { data: config, isLoading } = useEmailSettings();
  const updateEmail = useUpdateEmailSettings();
  const { canAdminister } = useCanAdministerOrg();

  const [apiKey, setApiKey] = useState("");
  const [from, setFrom] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!config || touched) return;
    setFrom(config.from ?? "");
    // The key itself is never sent back to the browser; the server reports
    // only whether one is stored. Leave the field blank so saving without
    // touching it cannot wipe the stored key.
    setApiKey("");
  }, [config, touched]);

  const hasStoredKey = Boolean(config?.hasResendApiKey);

  const handleSave = () => {
    const payload: { from?: string; resendApiKey?: string } = {};
    if (from.trim() !== (config?.from ?? "")) payload.from = from.trim();
    if (apiKey.trim()) payload.resendApiKey = apiKey.trim();

    if (Object.keys(payload).length === 0) {
      notifications.show({ message: "Nothing to save.", color: "gray" });
      return;
    }

    updateEmail.mutate(payload, {
      onSuccess: () => {
        setApiKey("");
        setTouched(false);
      },
    });
  };

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Mail size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>Outbound email</Text>
        </Group>
        <Text size="sm" c="dimmed" mt={4}>
          Used for invitations, magic-link sign-in and password resets.
        </Text>
      </Card.Section>

      <Stack p="md" gap="md">
        {!isLoading && !hasStoredKey && (
          <Alert color="blue" variant="light">
            No provider key is saved. Mail is being handed to the local SMTP
            server named by <code>SMTP_URL</code>, which is right for development
            but will not reach a real inbox once this is deployed.
          </Alert>
        )}

        <PasswordInput
          label="Resend API key"
          description={
            hasStoredKey
              ? "A key is saved. Leave blank to keep it, or paste a new one to replace it."
              : "Create one at resend.com, then paste it here."
          }
          placeholder={hasStoredKey ? "••••••••••••••••" : "re_..."}
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.currentTarget.value);
            setTouched(true);
          }}
          disabled={!canAdminister || isLoading}
          autoComplete="off"
        />

        <TextInput
          label="From address"
          description="Must be on a domain you have verified with the provider."
          placeholder="iCTRL <no-reply@your-domain.com>"
          value={from}
          onChange={(e) => {
            setFrom(e.currentTarget.value);
            setTouched(true);
          }}
          disabled={!canAdminister || isLoading}
        />

        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed">
            Keys are stored against this organisation and never sent back to the
            browser. See{" "}
            <Anchor href="https://resend.com/docs" target="_blank" rel="noreferrer">
              Resend's documentation
            </Anchor>
            .
          </Text>
          <Button
            onClick={handleSave}
            loading={updateEmail.isPending}
            disabled={!canAdminister}
            leftSection={<Save size={16} />}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
