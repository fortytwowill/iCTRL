import { useEffect, useState } from "react";
import { MessageSquare, Save } from "lucide-react";
import { Button, Card, Group, PasswordInput, Stack, Switch, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useSmsSettings, useUpdateSmsSettings } from "@/hooks/useInventory";
import { RecipientListInput } from "@/components/settings/RecipientListInput";

/**
 * Outbound SMS through the organisation's own Twilio account. Rendered only on
 * the master-admin route; the server enforces the role and applies the same
 * patterns (server/lib/sms.ts), because a disabled button is not a validation.
 * The Auth Token is never sent back to the browser, so the field is never
 * prefilled and a blank one keeps the stored token.
 */
const ACCOUNT_SID_PATTERN = /^AC[0-9a-fA-F]{32}$/;
const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;
const SID_RULE = "Account SID is AC followed by 32 hexadecimal characters";
const PHONE_RULE = "Phone numbers must be in international format, e.g. +15551234567";
const NO_RECIPIENT_RULE = "Add at least one alert recipient number before turning SMS on.";

export function SmsSettingsCard() {
  const { data: config, isLoading } = useSmsSettings();
  const updateSms = useUpdateSmsSettings();

  const [enabled, setEnabled] = useState(false);
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [fromNumber, setFromNumber] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientPending, setRecipientPending] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!config || touched) return;
    setEnabled(config.enabled);
    setAccountSid(config.accountSid);
    setFromNumber(config.fromNumber);
    setRecipients(config.alertRecipients);
    // The token is never sent back; blank keeps the stored one.
    setAuthToken("");
  }, [config, touched]);

  const hasStoredToken = Boolean(config?.hasAuthToken);

  // An empty field is not an error to report: it clears the stored value (the
  // server refuses to leave SMS switched on without all of them).
  const sidProblem = accountSid.trim() !== "" && !ACCOUNT_SID_PATTERN.test(accountSid.trim()) ? SID_RULE : null;
  const fromProblem = fromNumber.trim() !== "" && !PHONE_PATTERN.test(fromNumber.trim()) ? PHONE_RULE : null;
  const recipientsProblem = enabled && recipients.length === 0 ? NO_RECIPIENT_RULE : null;
  const blocked =
    sidProblem !== null || fromProblem !== null || recipientsProblem !== null || recipientPending;

  const handleSave = () => {
    if (blocked || !config) return;
    const payload: {
      enabled?: boolean;
      accountSid?: string;
      authToken?: string;
      fromNumber?: string;
      alertRecipients?: string[];
    } = {};
    if (enabled !== config.enabled) payload.enabled = enabled;
    if (accountSid.trim() !== config.accountSid) payload.accountSid = accountSid.trim();
    if (fromNumber.trim() !== config.fromNumber) payload.fromNumber = fromNumber.trim();
    if (JSON.stringify(recipients) !== JSON.stringify(config.alertRecipients)) {
      payload.alertRecipients = recipients;
    }
    if (authToken.trim()) payload.authToken = authToken.trim();

    if (Object.keys(payload).length === 0) {
      notifications.show({ message: "Nothing to save.", color: "gray" });
      return;
    }

    updateSms.mutate(payload, {
      onSuccess: () => {
        setAuthToken("");
        setTouched(false);
      },
    });
  };

  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setTouched(true);
  };

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <MessageSquare size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>Outbound SMS (Twilio)</Text>
        </Group>
      </Card.Section>

      <Stack p="md" gap="md">
        <Switch
          label="Send SMS alerts"
          checked={enabled}
          onChange={(e) => edit(setEnabled)(e.currentTarget.checked)}
          disabled={isLoading}
        />

        <TextInput
          label="Account SID"
          placeholder="AC..."
          value={accountSid}
          onChange={(e) => edit(setAccountSid)(e.currentTarget.value)}
          error={sidProblem}
          disabled={isLoading}
          autoComplete="off"
        />

        <PasswordInput
          label="Auth Token"
          description={
            hasStoredToken
              ? "A token is saved. Leave blank to keep it, or paste a new one to replace it."
              : "Shown next to the Account SID in the Twilio Console."
          }
          placeholder={hasStoredToken ? "••••••••••••••••" : undefined}
          value={authToken}
          onChange={(e) => edit(setAuthToken)(e.currentTarget.value)}
          disabled={isLoading}
          autoComplete="off"
        />

        <TextInput
          label="From number"
          description="A Twilio number you own, in international format."
          placeholder="+15551234567"
          value={fromNumber}
          onChange={(e) => edit(setFromNumber)(e.currentTarget.value)}
          error={fromProblem}
          disabled={isLoading}
        />

        <RecipientListInput
          label="Alert recipient numbers"
          description="Every number here gets each alert text message."
          placeholder="+15557654321"
          values={recipients}
          onChange={(next) => edit(setRecipients)(next)}
          validate={(entry) => (PHONE_PATTERN.test(entry) ? null : PHONE_RULE)}
          onPendingChange={setRecipientPending}
          error={recipientsProblem}
          disabled={isLoading}
        />

        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed">
            The Auth Token is stored against this organisation and never sent back to the browser.
          </Text>
          <Button
            onClick={handleSave}
            loading={updateSms.isPending}
            disabled={blocked}
            leftSection={<Save size={16} />}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
