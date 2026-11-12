import { useEffect, useState } from "react";
import { z } from "zod";
import { Mail, Save } from "lucide-react";
import {
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  PasswordInput,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useEmailSettings, useUpdateEmailSettings } from "@/hooks/useInventory";
import { RecipientListInput } from "@/components/settings/RecipientListInput";

/**
 * Outbound email configuration. Rendered only on the master-admin route
 * (Configurations); the server enforces the role on every call.
 *
 * The key is entered here rather than baked into the deployment because a
 * self-hosted install is handed over as an image: the operator who runs it is
 * not the person who built it, and should not have to edit a compose file to
 * make sign-in links work.
 *
 * In development nothing needs to be entered at all — SMTP_URL points at the
 * local Mailpit catcher and the server prefers a saved key only when one
 * exists.
 *
 * The "Send email alerts" switch controls stock alert emails only. Invitations,
 * magic-link sign-in and password resets are never held back by it.
 */
/**
 * The From address, in the two forms a mail provider accepts: a bare address,
 * or a display name with the address in angle brackets.
 *
 * Nothing validated this field, so `this is not an address <<>>` was saved and
 * outbound mail only failed later, the next time a sign-in link was sent.
 * `PUT /api/settings/email` applies the same rule, because a disabled button is
 * not a validation.
 *
 * A host with no dot — `no-reply@localhost` — is refused along with the rest: a
 * provider will not accept it either, and a deployment with no provider key
 * hands its mail to SMTP_URL without consulting this setting at all.
 */
const DISPLAY_NAME_ADDRESS = /^[^<>]*<([^<>]+)>$/;
const FROM_ADDRESS_RULE =
  'Must be an email address, optionally as "Name <address@domain>".';
const NO_RECIPIENT_RULE = "Add at least one alert recipient before turning email alerts on.";

export function isUsableFromAddress(value: string): boolean {
  const trimmed = value.trim();
  const bracketed = DISPLAY_NAME_ADDRESS.exec(trimmed);
  const address = (bracketed ? bracketed[1] : trimmed).trim();
  return z.string().email().safeParse(address).success;
}

function validateRecipient(entry: string): string | null {
  return z.string().email().safeParse(entry).success ? null : "Must be a single email address.";
}

export function EmailSettingsCard() {
  const { data: config, isLoading } = useEmailSettings();
  const updateEmail = useUpdateEmailSettings();

  const [apiKey, setApiKey] = useState("");
  const [from, setFrom] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientPending, setRecipientPending] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!config || touched) return;
    setFrom(config.from ?? "");
    setEnabled(config.enabled);
    setRecipients(config.alertRecipients);
    // The key itself is never sent back to the browser; the server reports
    // only whether one is stored. Leave the field blank so saving without
    // touching it cannot wipe the stored key.
    setApiKey("");
  }, [config, touched]);

  const hasStoredKey = Boolean(config?.hasResendApiKey);

  // An empty field is not a problem to report: it clears the stored address and
  // sends the deployment back to SMTP_URL.
  const fromProblem =
    from.trim() !== "" && !isUsableFromAddress(from) ? FROM_ADDRESS_RULE : null;
  const recipientsProblem = enabled && recipients.length === 0 ? NO_RECIPIENT_RULE : null;
  const blocked = fromProblem !== null || recipientsProblem !== null || recipientPending;

  const handleSave = () => {
    if (blocked || !config) return;
    const payload: { from?: string; resendApiKey?: string; enabled?: boolean; alertRecipients?: string[] } = {};
    if (from.trim() !== (config.from ?? "")) payload.from = from.trim();
    if (enabled !== config.enabled) payload.enabled = enabled;
    if (JSON.stringify(recipients) !== JSON.stringify(config.alertRecipients)) {
      payload.alertRecipients = recipients;
    }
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
      </Card.Section>

      <Stack p="md" gap="md">
        {!isLoading && !hasStoredKey && (
          <Alert color="blue" variant="light">
            No provider key is saved. Mail is being handed to the local SMTP
            server named by <code>SMTP_URL</code>, which is right for development
            but will not reach a real inbox once this is deployed.
          </Alert>
        )}

        <Switch
          label="Send email alerts"
          description="Switches stock alert emails only. Invitations, sign-in links and password resets are always sent."
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.currentTarget.checked);
            setTouched(true);
          }}
          disabled={isLoading}
        />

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
          disabled={isLoading}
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
          error={fromProblem}
          disabled={isLoading}
        />

        <RecipientListInput
          label="Alert email recipients"
          description="Every address here gets each alert email, as its own message."
          placeholder="ops@your-company.com"
          values={recipients}
          onChange={(next) => {
            setRecipients(next);
            setTouched(true);
          }}
          validate={validateRecipient}
          onPendingChange={setRecipientPending}
          error={recipientsProblem}
          disabled={isLoading}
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
