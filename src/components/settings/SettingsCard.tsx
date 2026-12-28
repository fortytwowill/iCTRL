import type { ReactNode } from "react";
import { Button, Card, Group, Skeleton, Stack, Text, Title } from "@mantine/core";
import { Save, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LoadError } from "@/components/common/LoadError";

interface SettingsCardProps<T> {
  icon: LucideIcon;
  title: string;
  description?: string;
  query: { data: T | undefined; isError: boolean; refetch: () => unknown };
  children: (data: T) => ReactNode;
}

export function SettingsCard<T>({ icon: Icon, title, description, query, children }: SettingsCardProps<T>) {
  const { t } = useTranslation();
  return (
    <Card withBorder>
      <Card.Section withBorder p="md">
        <Group gap="xs">
          <Icon size={18} color="var(--mantine-primary-color-filled)" />
          <Title order={2} size="h4">{title}</Title>
        </Group>
        {description && (
          <Text size="sm" c="dimmed" mt={4}>
            {description}
          </Text>
        )}
      </Card.Section>
      <Stack p="md" gap="md">
        {query.data !== undefined && query.data !== null ? (
          children(query.data)
        ) : query.isError ? (
          <LoadError message={t("configuration.loadFailed")} onRetry={() => query.refetch()} />
        ) : (
          <Skeleton height={200} />
        )}
      </Stack>
    </Card>
  );
}

interface SaveRowProps {
  onSave: () => void;
  saving: boolean;
  disabled: boolean;
  note?: ReactNode;
}

export function SaveRow({ onSave, saving, disabled, note }: SaveRowProps) {
  const { t } = useTranslation();
  return (
    <Group justify={note ? "space-between" : "flex-end"} align="center">
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
      <Button onClick={onSave} loading={saving} disabled={disabled} leftSection={<Save size={16} />}>
        {t("misc.save")}
      </Button>
    </Group>
  );
}
