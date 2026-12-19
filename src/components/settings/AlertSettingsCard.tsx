import { useEffect, useState } from "react";
import { Bell, Save } from "lucide-react";
import { Alert, Button, Card, Checkbox, Group, Skeleton, Stack, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useAlertSettings, useUpdateAlertSettings, type AlertSettingsView } from "@/hooks/useInventory";
import { ALERT_KINDS, type AlertKind } from "@/types/inventory";

/**
 * Which stock events send an alert, per channel. A channel with nowhere to send
 * (no alert recipient, or Twilio off) has its switches disabled, so nobody
 * ticks a box that does nothing. Rendered only on the master-admin route.
 */
export function AlertSettingsCard() {
  const { t } = useTranslation();
  const { data, isLoading } = useAlertSettings();
  const updateAlerts = useUpdateAlertSettings();
  const [rules, setRules] = useState<AlertSettingsView["rules"] | null>(null);

  useEffect(() => {
    if (data) setRules(data.rules);
  }, [data]);

  const dirty = Boolean(data && rules && JSON.stringify(rules) !== JSON.stringify(data.rules));

  const toggle = (kind: AlertKind, channel: "email" | "sms", value: boolean) =>
    setRules((current) =>
      current ? { ...current, [kind]: { ...current[kind], [channel]: value } } : current,
    );

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Bell size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>{t("configuration.alerts.title")}</Text>
        </Group>
      </Card.Section>

      <Stack p="md" gap="md">
        {data && !data.emailReady && (
          <Alert color="blue" variant="light">
            {t("configuration.alerts.emailNeeds")}
          </Alert>
        )}
        {data && !data.smsReady && (
          <Alert color="blue" variant="light">
            {t("configuration.alerts.smsNeeds")}
          </Alert>
        )}

        {isLoading || !rules || !data ? (
          <Skeleton height={200} />
        ) : (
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
                        disabled={!data.emailReady}
                        onChange={(e) => toggle(kind, "email", e.currentTarget.checked)}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        aria-label={t("configuration.alerts.bySms", { label })}
                        checked={rules[kind].sms}
                        disabled={!data.smsReady}
                        onChange={(e) => toggle(kind, "sms", e.currentTarget.checked)}
                      />
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}

        <Group justify="flex-end">
          <Button
            onClick={() => rules && updateAlerts.mutate(rules)}
            loading={updateAlerts.isPending}
            disabled={!dirty}
            leftSection={<Save size={16} />}
          >
            {t("misc.save")}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
