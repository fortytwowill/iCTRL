import { useEffect, useState } from "react";
import { Bell, Save } from "lucide-react";
import { Alert, Button, Card, Checkbox, Group, Skeleton, Stack, Table, Text } from "@mantine/core";
import { useAlertSettings, useUpdateAlertSettings, type AlertSettingsView } from "@/hooks/useInventory";
import { ALERT_KINDS, type AlertKind } from "@/types/inventory";

const ALERT_COPY: Record<AlertKind, { label: string; description: string }> = {
  out_of_stock: { label: "Out of stock", description: "An item reaches zero." },
  low_stock: { label: "Low stock", description: "An item falls to its ABC low-stock level." },
  overstock: { label: "Overstock", description: "An item rises above its optimal level." },
  back_in_stock: { label: "Back in stock", description: "An item at zero gets stock again." },
  item_added: { label: "Item added", description: "A new item is created." },
  item_removed: { label: "Item removed", description: "An item is deleted." },
  checkout_recorded: { label: "Checkout recorded", description: "Every checkout." },
  return_recorded: { label: "Return recorded", description: "Every return." },
  restock_received: { label: "Restock received", description: "Every restock." },
};

/**
 * Which stock events send an alert, per channel. A channel with nowhere to send
 * (no alert recipient, or Twilio off) has its switches disabled, so nobody
 * ticks a box that does nothing. Rendered only on the master-admin route.
 */
export function AlertSettingsCard() {
  const { data, isLoading } = useAlertSettings();
  const updateAlerts = useUpdateAlertSettings();
  const [rules, setRules] = useState<AlertSettingsView["rules"] | null>(null);

  useEffect(() => {
    if (data) setRules(data.rules);
  }, [data]);

  const dirty = Boolean(data && rules && JSON.stringify(rules) !== JSON.stringify(data.rules));

  const toggle = (kind: AlertKind, channel: "email" | "sms", value: boolean) =>
    setRules((current) => (current ? { ...current, [kind]: { ...current[kind], [channel]: value } } : current));

  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Bell size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={600}>Alerts</Text>
        </Group>
      </Card.Section>

      <Stack p="md" gap="md">
        {data && !data.emailReady && (
          <Alert color="blue" variant="light">
            Email alerts need "Send email alerts" switched on, with at least one alert recipient, under Outbound email.
          </Alert>
        )}
        {data && !data.smsReady && (
          <Alert color="blue" variant="light">
            SMS alerts need Twilio switched on, with at least one alert recipient number, under Outbound SMS.
          </Alert>
        )}

        {isLoading || !rules || !data ? (
          <Skeleton height={200} />
        ) : (
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Alert</Table.Th>
                <Table.Th>Email</Table.Th>
                <Table.Th>SMS</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {ALERT_KINDS.map((kind) => {
                const { label, description } = ALERT_COPY[kind];
                return (
                  <Table.Tr key={kind}>
                    <Table.Td>
                      <Text size="sm" fw={500}>{label}</Text>
                      <Text size="xs" c="dimmed">{description}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        aria-label={`${label} by email`}
                        checked={rules[kind].email}
                        disabled={!data.emailReady}
                        onChange={(e) => toggle(kind, "email", e.currentTarget.checked)}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Checkbox
                        aria-label={`${label} by SMS`}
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
            Save
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
