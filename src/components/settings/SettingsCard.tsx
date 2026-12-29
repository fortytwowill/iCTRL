import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { Button, Card, Group, Skeleton, Stack, Text, Title, VisuallyHidden, type ButtonProps } from "@mantine/core";
import { Check, Save, type LucideIcon } from "lucide-react";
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

/**
 * A Save button that says "Saved" on itself for two seconds after a successful save.
 * The hidden status line lets a screen reader hear it too.
 */
export function SaveButton({
  saved,
  children,
  icon,
  ...buttonProps
}: ButtonProps &
  Omit<ComponentPropsWithoutRef<"button">, keyof ButtonProps> & { saved: boolean; children: ReactNode; icon?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <Button {...buttonProps} leftSection={saved ? <Check size={16} /> : (icon ?? <Save size={16} />)}>
        {saved ? t("misc.saved") : children}
      </Button>
      <VisuallyHidden role="status">{saved ? t("misc.saved") : ""}</VisuallyHidden>
    </>
  );
}

interface SaveRowProps {
  onSave: () => void;
  saving: boolean;
  disabled: boolean;
  saved: boolean;
  note?: ReactNode;
}

export function SaveRow({ onSave, saving, disabled, saved, note }: SaveRowProps) {
  const { t } = useTranslation();
  return (
    <Group justify={note ? "space-between" : "flex-end"} align="center">
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
      <SaveButton saved={saved} onClick={onSave} loading={saving} disabled={disabled}>
        {t("misc.save")}
      </SaveButton>
    </Group>
  );
}
