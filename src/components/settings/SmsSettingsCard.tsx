import { useState } from "react";
import { PasswordInput, Switch, TextInput } from "@mantine/core";
import { MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RecipientListInput } from "@/components/settings/RecipientListInput";
import { SaveRow, SettingsCard } from "@/components/settings/SettingsCard";
import { useSettingsDraft } from "@/components/settings/useSettingsDraft";
import { useSmsSettings, useUpdateSmsSettings, type SmsSettingsView } from "@/hooks/useOrgSettings";
import { PHONE_PATTERN, TWILIO_ACCOUNT_SID_PATTERN } from "@shared/contact";

export function SmsSettingsCard() {
  const { t } = useTranslation();
  const query = useSmsSettings();
  return (
    <SettingsCard icon={MessageSquare} title={t("configuration.sms.title")} query={query}>
      {(config) => <SmsSettingsForm config={config} />}
    </SettingsCard>
  );
}

function SmsSettingsForm({ config: { hasAuthToken, ...stored } }: { config: SmsSettingsView }) {
  const { t } = useTranslation();
  const { values, edit, save, saving, saved } = useSettingsDraft(
    { ...stored, authToken: "" },
    useUpdateSmsSettings(),
  );
  const [recipientPending, setRecipientPending] = useState(false);

  // Blank is allowed: it clears the stored value.
  const problem = (value: string, pattern: RegExp, rule: string) =>
    value.trim() !== "" && !pattern.test(value.trim()) ? t(rule) : null;
  const sidProblem = problem(values.accountSid, TWILIO_ACCOUNT_SID_PATTERN, "configuration.sms.sidRule");
  const fromProblem = problem(values.fromNumber, PHONE_PATTERN, "configuration.sms.phoneRule");
  const recipientsProblem =
    values.enabled && values.alertRecipients.length === 0 ? t("configuration.sms.noRecipientRule") : null;

  return (
    <>
      <Switch
        label={t("configuration.sms.sendSmsAlerts")}
        checked={values.enabled}
        onChange={(e) => edit({ enabled: e.currentTarget.checked })}
      />
      <TextInput
        label={t("configuration.sms.accountSid")}
        placeholder="AC..."
        value={values.accountSid}
        onChange={(e) => edit({ accountSid: e.currentTarget.value })}
        error={sidProblem}
        autoComplete="off"
      />
      <PasswordInput
        label={t("configuration.sms.authToken")}
        description={
          hasAuthToken ? t("configuration.sms.tokenSaved") : t("configuration.sms.tokenShownInConsole")
        }
        placeholder={hasAuthToken ? "••••••••••••••••" : undefined}
        value={values.authToken}
        onChange={(e) => edit({ authToken: e.currentTarget.value })}
        autoComplete="off"
      />
      <TextInput
        label={t("configuration.sms.fromNumber")}
        description={t("configuration.sms.fromNumberDescription")}
        placeholder="+15551234567"
        value={values.fromNumber}
        onChange={(e) => edit({ fromNumber: e.currentTarget.value })}
        error={fromProblem}
      />
      <RecipientListInput
        label={t("configuration.sms.alertRecipientNumbers")}
        description={t("configuration.sms.alertRecipientNumbersDescription")}
        placeholder="+15557654321"
        values={values.alertRecipients}
        onChange={(alertRecipients) => edit({ alertRecipients })}
        validate={(entry) => problem(entry, PHONE_PATTERN, "configuration.sms.phoneRule")}
        onPendingChange={setRecipientPending}
        error={recipientsProblem}
      />
      <SaveRow
        onSave={save}
        saving={saving}
        saved={saved}
        disabled={
          sidProblem !== null || fromProblem !== null || recipientsProblem !== null || recipientPending
        }
        note={t("configuration.sms.tokenStorageNote")}
      />
    </>
  );
}
