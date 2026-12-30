import { useState } from "react";
import { useSavedFlash } from "@/hooks/useSavedFlash";
import { Alert, Checkbox, Table, Text } from "@mantine/core";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SaveRow, SettingsCard } from "@/components/settings/SettingsCard";
import { useAlertSettings, useUpdateAlertSettings, type AlertSettingsView } from "@/hooks/useOrgSettings";
import { ALERT_KINDS, type AlertKind } from "@shared/alerts";

export function AlertSettingsCard() {
  const { t } = useTranslation();
  const query = useAlertSettings();
  return (
    <SettingsCard icon={Bell} title={t("configuration.alerts.title")} query={query}>
      {(settings) => <AlertSettingsForm settings={settings} />}
    </SettingsCard>
  );
}

function AlertSettingsForm({ settings }: { settings: AlertSettingsView }) {
  const { t } = useTranslation();
  const updateAlerts = useUpdateAlertSettings();
  /** Null until something is ticked: a refetch after an email or SMS change keeps unsaved ticks. */
  const [draft, setDraft] = useState<AlertSettingsView["rules"] | null>(null);
  const [saved, flash] = useSavedFlash();
  const rules = draft ?? settings.rules;
  const dirty = JSON.stringify(rules) !== JSON.stringify(settings.rules);

  const toggle = (kind: AlertKind, channel: "email" | "sms", value: boolean) =>
    setDraft({ ...rules, [kind]: { ...rules[kind], [channel]: value } });

  return (
    <>
      {!settings.emailReady && (
        <Alert color="blue" variant="light">
          {t("configuration.alerts.emailNeeds")}
        </Alert>
      )}
      {!settings.smsReady && (
        <Alert color="blue" variant="light">
          {t("configuration.alerts.smsNeeds")}
        </Alert>
      )}
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("configuration.alerts.alertColumn")}</Table.Th>
            <Table.Th>{t("configuration.alerts.emailColumn")}</Table.Th>
            <Table.Th>{t("configuration.alerts.smsColumn")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {ALERT_KINDS.map((kind) => {
            const label = t(`configuration.alerts.kinds.${kind}.label`);
            const description = t(`configuration.alerts.kinds.${kind}.description`);
            return (
              <Table.Tr key={kind}>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {label}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {description}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Checkbox
                    aria-label={t("configuration.alerts.byEmail", { label })}
                    checked={rules[kind].email}
                    disabled={!settings.emailReady}
                    onChange={(e) => toggle(kind, "email", e.currentTarget.checked)}
                  />
                </Table.Td>
                <Table.Td>
                  <Checkbox
                    aria-label={t("configuration.alerts.bySms", { label })}
                    checked={rules[kind].sms}
                    disabled={!settings.smsReady}
                    onChange={(e) => toggle(kind, "sms", e.currentTarget.checked)}
                  />
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
      <SaveRow
        onSave={() =>
          updateAlerts.mutate(rules, {
            onSuccess: () => {
              setDraft(null);
              flash();
            },
          })
        }
        saving={updateAlerts.isPending}
        saved={saved}
        disabled={!dirty}
      />
    </>
  );
}
