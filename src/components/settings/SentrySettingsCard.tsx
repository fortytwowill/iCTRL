import { TextInput } from "@mantine/core";
import { Bug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SaveRow, SettingsCard } from "@/components/settings/SettingsCard";
import { useSettingsDraft } from "@/components/settings/useSettingsDraft";
import { useSentrySettings, useUpdateSentrySettings, type SentrySettingsView } from "@/hooks/useOrgSettings";
import { isUsableSentryDsn } from "@shared/error-reporting-rules";

/** The organisation's Sentry project. A DSN is not a secret, so it is shown again after saving. */
export function SentrySettingsCard() {
  const { t } = useTranslation();
  const query = useSentrySettings();
  return (
    <SettingsCard
      icon={Bug}
      title={t("configuration.sentry.title")}
      description={t("configuration.sentry.description")}
      query={query}
    >
      {(config) => <SentrySettingsForm config={config} />}
    </SettingsCard>
  );
}

function SentrySettingsForm({ config }: { config: SentrySettingsView }) {
  const { t } = useTranslation();
  const { values, edit, save, saving, saved } = useSettingsDraft({ dsn: config.dsn }, useUpdateSentrySettings());
  const dsn = values.dsn.trim();
  const problem = dsn === "" || isUsableSentryDsn(dsn) ? null : t("configuration.sentry.dsnRule");

  return (
    <>
      <TextInput
        label={t("configuration.sentry.dsnLabel")}
        description={t("configuration.sentry.dsnDescription")}
        placeholder="https://publickey@o0.ingest.sentry.io/0"
        value={values.dsn}
        onChange={(e) => edit({ dsn: e.currentTarget.value })}
        error={problem}
        autoComplete="off"
      />
      <SaveRow onSave={save} saving={saving} saved={saved} disabled={problem !== null} />
    </>
  );
}
