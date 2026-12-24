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
import { useTranslation } from "react-i18next";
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

export function isUsableFromAddress(value: string): boolean {
  const trimmed = value.trim();
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(trimmed)) return false;
  const bracketed = DISPLAY_NAME_ADDRESS.exec(trimmed);
  const address = (bracketed ? bracketed[1] : trimmed).trim();
  return z.string().email().safeParse(address).success;
}

export function EmailSettingsCard() {
  const { t } = useTranslation();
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
    from.trim() !== "" && !isUsableFromAddress(from) ? t("configuration.email.fromAddressRule") : null;
  const recipientsProblem =
    enabled && recipients.length === 0 ? t("configuration.email.noRecipientRule") : null;
  const blocked = fromProblem !== null || recipientsProblem !== null || recipientPending;

  const handleSave = () => {
    if (blocked || !config) return;
    const payload: { from?: string; resendApiKey?: string; enabled?: boolean; alertRecipients?: string[] } =
      {};
    if (from.trim() !== (config.from ?? "")) payload.from = from.trim();
    if (enabled !== config.enabled) payload.enabled = enabled;
    if (JSON.stringify(recipients) !== JSON.stringify(config.alertRecipients)) {
      payload.alertRecipients = recipients;
    }
    if (apiKey.trim()) payload.resendApiKey = apiKey.trim();

    if (Object.keys(payload).length === 0) {
      notifications.show({ message: t("misc.nothingToSave"), color: "gray" });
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
          <Text fw={600}>{t("configuration.email.title")}</Text>
        </Group>
      </Card.Section>

      <Stack p="md" gap="md">
        {!isLoading && !hasStoredKey && (
          <Alert color="blue" variant="light">
            {t("configuration.email.noProviderKeyBefore")} <code>SMTP_URL</code>
            {t("configuration.email.noProviderKeyAfter")} {t("configuration.email.membersOnlyWithoutKey")}
          </Alert>
        )}

        <Switch
          label={t("configuration.email.sendEmailAlerts")}
          description={t("configuration.email.sendEmailAlertsDescription")}
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.currentTarget.checked);
            setTouched(true);
          }}
          disabled={isLoading}
        />

        <PasswordInput
          label={t("configuration.email.resendApiKey")}
          description={
            hasStoredKey ? t("configuration.email.apiKeySaved") : t("configuration.email.apiKeyCreate")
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
          label={t("configuration.email.fromAddress")}
          description={t("configuration.email.fromAddressDescription")}
          placeholder={t("configuration.email.fromAddressPlaceholder")}
          value={from}
          onChange={(e) => {
            setFrom(e.currentTarget.value);
            setTouched(true);
          }}
          error={fromProblem}
          disabled={isLoading}
        />

        <RecipientListInput
          label={t("configuration.email.alertEmailRecipients")}
          description={t("configuration.email.alertEmailRecipientsDescription")}
          placeholder="ops@your-company.com"
          values={recipients}
          onChange={(next) => {
            setRecipients(next);
            setTouched(true);
          }}
          validate={(entry) =>
            z.string().email().safeParse(entry).success ? null : t("configuration.email.recipientRule")
          }
          onPendingChange={setRecipientPending}
          error={recipientsProblem}
          disabled={isLoading}
        />

        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed">
            {t("configuration.email.keysNoteBefore")}{" "}
            <Anchor href="https://resend.com/docs" target="_blank" rel="noreferrer">
              {t("configuration.email.resendDocs")}
            </Anchor>
            .
          </Text>
          <Button
            onClick={handleSave}
            loading={updateEmail.isPending}
            disabled={blocked}
            leftSection={<Save size={16} />}
          >
            {t("misc.save")}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
