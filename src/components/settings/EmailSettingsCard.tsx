import { useState } from "react";
import { Alert, Anchor, PasswordInput, Switch, TextInput } from "@mantine/core";
import { Mail } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RecipientListInput } from "@/components/settings/RecipientListInput";
import { SaveRow, SettingsCard } from "@/components/settings/SettingsCard";
import { useSettingsDraft } from "@/components/settings/useSettingsDraft";
import { useEmailSettings, useUpdateEmailSettings, type EmailSettingsView } from "@/hooks/useOrgSettings";
import { isEmailAddress, isUsableFromAddress } from "@shared/contact";

/**
 * Outbound email. The switch holds back stock alerts only: invitations, sign-in links and
 * password resets always send.
 */
export function EmailSettingsCard() {
  const { t } = useTranslation();
  const query = useEmailSettings();
  return (
    <SettingsCard icon={Mail} title={t("configuration.email.title")} query={query}>
      {(config) => <EmailSettingsForm config={config} />}
    </SettingsCard>
  );
}

function EmailSettingsForm({ config }: { config: EmailSettingsView }) {
  const { t } = useTranslation();
  const { hasResendApiKey, from: storedFrom = "", enabled: storedEnabled, alertRecipients: storedRecipients } = config;
  const { values, edit, save, saving, saved } = useSettingsDraft(
    { resendApiKey: "", from: storedFrom, enabled: storedEnabled, alertRecipients: storedRecipients },
    useUpdateEmailSettings(),
  );
  const [recipientPending, setRecipientPending] = useState(false);

  // Blank is allowed: it clears the stored address and mail goes through SMTP_URL.
  const fromProblem =
    values.from.trim() !== "" && !isUsableFromAddress(values.from)
      ? t("configuration.email.fromAddressRule")
      : null;
  const recipientsProblem =
    values.enabled && values.alertRecipients.length === 0 ? t("configuration.email.noRecipientRule") : null;

  return (
    <>
      {!hasResendApiKey && (
        <Alert color="blue" variant="light">
          {t("configuration.email.noProviderKeyBefore")} <code>SMTP_URL</code>
          {t("configuration.email.noProviderKeyAfter")} {t("configuration.email.membersOnlyWithoutKey")}
        </Alert>
      )}

      <Switch
        label={t("configuration.email.sendEmailAlerts")}
        description={t("configuration.email.sendEmailAlertsDescription")}
        checked={values.enabled}
        onChange={(e) => edit({ enabled: e.currentTarget.checked })}
      />
      <PasswordInput
        label={t("configuration.email.resendApiKey")}
        description={
          hasResendApiKey ? t("configuration.email.apiKeySaved") : t("configuration.email.apiKeyCreate")
        }
        placeholder={hasResendApiKey ? "••••••••••••••••" : "re_..."}
        value={values.resendApiKey}
        onChange={(e) => edit({ resendApiKey: e.currentTarget.value })}
        autoComplete="off"
      />
      <TextInput
        label={t("configuration.email.fromAddress")}
        description={t("configuration.email.fromAddressDescription")}
        placeholder={t("configuration.email.fromAddressPlaceholder")}
        value={values.from}
        onChange={(e) => edit({ from: e.currentTarget.value })}
        error={fromProblem}
      />
      <RecipientListInput
        label={t("configuration.email.alertEmailRecipients")}
        description={t("configuration.email.alertEmailRecipientsDescription")}
        placeholder="ops@your-company.com"
        values={values.alertRecipients}
        onChange={(alertRecipients) => edit({ alertRecipients })}
        validate={(entry) => (isEmailAddress(entry) ? null : t("configuration.email.recipientRule"))}
        onPendingChange={setRecipientPending}
        error={recipientsProblem}
      />
      <SaveRow
        onSave={save}
        saved={saved}
        saving={saving}
        disabled={fromProblem !== null || recipientsProblem !== null || recipientPending}
        note={
          <>
            {t("configuration.email.keysNoteBefore")}{" "}
            <Anchor href="https://resend.com/docs" target="_blank" rel="noreferrer">
              {t("configuration.email.resendDocs")}
            </Anchor>
            .
          </>
        }
      />
    </>
  );
}
