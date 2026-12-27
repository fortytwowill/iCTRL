import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { Package, Pencil, User, FolderKanban } from "lucide-react";
import { Badge, Button, Card, Group, Stack, Text } from "@mantine/core";
import { AbcBadge } from "@/components/common/AbcBadge";
import type { TransactionLog } from "@/types/inventory";
import motionClasses from "@/components/ui/motion.module.css";
import surfaces from "@/components/ui/surfaces.module.css";
import { dateLocales } from "@/lib/dateLocale";

interface LogCardProps {
  log: TransactionLog;
  tone: "green" | "red";
  icon: ReactNode;
  badges: ReactNode;
  userFallback: string;
  projectFallback?: string;
  onEdit?: () => void;
}

export function LogCard({ log, tone, icon, badges, userFallback, projectFallback, onEdit }: LogCardProps) {
  const { t, i18n } = useTranslation();
  const dateLocale = dateLocales[i18n.language];
  const projectName = log.projects?.project_name || projectFallback;
  return (
    <Card withBorder padding="md" className={motionClasses.hoverCard}>
      <Group align="flex-start" gap="md" wrap="nowrap">
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: "var(--mantine-radius-md)",
            backgroundColor: `var(--mantine-color-${tone}-light)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <Stack gap="xs">
            <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
              <Group gap="xs" wrap="wrap" style={{ minWidth: 0 }}>
                <Package size={16} color="var(--mantine-color-dimmed)" style={{ flexShrink: 0 }} />
                <Text fw={500} style={{ wordBreak: "break-word" }}>
                  {log.items?.description || log.item_code}
                </Text>
                {badges}
                {log.items?.abc_curve && <AbcBadge curve={log.items.abc_curve} />}
              </Group>
              <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
                <Text size="xs" c="dimmed">
                  {format(new Date(log.created_at), "PP p", { locale: dateLocale })}
                </Text>
                {onEdit && (
                  <Button
                    variant="default"
                    size="compact-sm"
                    onClick={onEdit}
                    leftSection={<Pencil size={14} />}
                    className={surfaces.touchTarget}
                  >
                    {t("logs.edit")}
                  </Button>
                )}
              </Group>
            </Group>

            <Group gap="md" wrap="wrap">
              <Text size="xs" ff="monospace" c="dimmed">
                {t("logs.transactionId")} {log.id}
              </Text>
              <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
                <User size={12} style={{ flexShrink: 0 }} />
                <Text size="sm" c="dimmed" truncate>
                  {log.profile?.full_name || userFallback}
                </Text>
              </Group>
              {projectName && (
                <Group gap={4} wrap="nowrap" style={{ minWidth: 0 }}>
                  <FolderKanban size={12} style={{ flexShrink: 0 }} />
                  <Text size="sm" c="dimmed" truncate>
                    {projectName}
                  </Text>
                </Group>
              )}
              {/* Mantine v9 draws `light` grey near-black on a dark card; `default` reads in both schemes. */}
              {log.items?.category && (
                <Badge variant="default" size="xs">
                  {log.items.category}
                </Badge>
              )}
              {log.items?.locations?.name && (
                <Badge variant="default" size="xs">
                  {log.items.locations.name}
                </Badge>
              )}
            </Group>
          </Stack>
        </div>
      </Group>
    </Card>
  );
}
