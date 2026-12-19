import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { format } from "date-fns";
import { frCA } from "date-fns/locale";
import { Package, Pencil, User, FolderKanban } from "lucide-react";
import { Badge, Button, Card, Group, Stack, Text } from "@mantine/core";
import type { TransactionLog } from "@/types/inventory";
import motionClasses from "@/components/ui/motion.module.css";
import surfaces from "@/components/ui/surfaces.module.css";

const ABC_BADGE_COLOR: Record<string, string> = { A: "red", B: "yellow", C: "gray" };

interface LogCardProps {
  log: TransactionLog;
  /** Tints the icon tile; the icon itself carries its own colour. */
  tone: "green" | "red";
  icon: ReactNode;
  /** Badges that say what this movement was, shown between the item name and its ABC class. */
  badges: ReactNode;
  /** Shown when the row has no user. */
  userFallback: string;
  /** When set, the project line is always shown and falls back to this; otherwise it is hidden for rows without a project. */
  projectFallback?: string;
  /** Present only when the viewer may edit. */
  onEdit?: () => void;
}

export function LogCard({ log, tone, icon, badges, userFallback, projectFallback, onEdit }: LogCardProps) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language.startsWith("fr") ? frCA : undefined;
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
                {log.items?.abc_curve && (
                  <Badge color={ABC_BADGE_COLOR[log.items.abc_curve] ?? "gray"} variant="outline">
                    {log.items.abc_curve}
                  </Badge>
                )}
              </Group>
              <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
                <Text size="xs" c="dimmed">
                  {format(new Date(log.created_at), "MMM d, yyyy h:mm a", { locale: dateLocale })}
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
              {/* `default`, not `light color="gray"`. Mantine v9 made the light
                  variant solid, which renders a grey badge as near-black on a
                  near-black card in dark mode. The default variant is the
                  theme-aware neutral and reads in both schemes. */}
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
