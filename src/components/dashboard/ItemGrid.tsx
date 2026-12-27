import type { CSSProperties } from "react";
import { ActionIcon, Badge, Card, Checkbox, Group, Skeleton, Text } from "@mantine/core";
import { QrCode } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AbcBadge } from "@/components/common/AbcBadge";
import { formatMoney } from "@/components/dashboard/formatMoney";
import type { ItemListProps } from "@/components/dashboard/ItemTable";
import { QUANTITY_COLORS, StockStatusBadge } from "@/components/dashboard/StockStatusBadge";
import motionClasses from "@/components/ui/motion.module.css";
import surfaces from "@/components/ui/surfaces.module.css";

export function ItemGrid({ rows, thresholds, isLoading, selection, onShowQr }: ItemListProps) {
  const { t } = useTranslation();
  return (
    <div
      style={{
        display: "grid",
        gap: "var(--mantine-spacing-md)",
        gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
      }}
    >
      {isLoading ? (
        Array.from({ length: 8 }).map((_, i) => (
          <Card key={i} withBorder padding="md" radius="md">
            <Skeleton h={170} />
          </Card>
        ))
      ) : (
        rows.map((row, index) => {
          const { item, status } = row;
          return (
            <Card
              key={item.item_code}
              withBorder
              padding="md"
              radius="md"
              className={motionClasses.staggerItem}
              style={{ position: "relative", "--i": index } as CSSProperties}
            >
              {selection && (
                <div style={{ position: "absolute", right: 12, top: 12 }}>
                  <Checkbox
                    checked={selection.codes.has(item.item_code)}
                    onChange={(e) => selection.toggle([item.item_code], e.currentTarget.checked)}
                    aria-label={t("dashboard.selectItem", { code: item.item_code })}
                  />
                </div>
              )}
              <Group justify="space-between" align="flex-start" mb="sm">
                <div>
                  <Text ff="monospace" fz="xs" c="dimmed">
                    {item.item_code}
                  </Text>
                  <Text fw={500} lineClamp={2}>
                    {item.description}
                  </Text>
                  <Text fz="xs" c="dimmed" mt={4}>
                    {t("dashboard.vendorWithName", { name: item.vendors?.name || "-" })}
                  </Text>
                </div>
                <Group gap={4}>
                  <ActionIcon
                    variant="subtle"
                    color="blue"
                    size="lg"
                    onClick={() => onShowQr(item)}
                    title={t("dashboard.generateQrCode")}
                    aria-label={t("dashboard.generateQrCodeFor", { code: item.item_code })}
                    className={surfaces.touchTarget}
                  >
                    <QrCode size={16} />
                  </ActionIcon>
                  <AbcBadge curve={item.abc_curve} />
                </Group>
              </Group>

              <Group justify="space-between" mb="sm">
                <Badge variant="light" size="sm">
                  {item.category}
                </Badge>
                <Text fz="xl" fw={700} c={QUANTITY_COLORS[status]}>
                  {item.amount}
                </Text>
              </Group>

              <Group justify="space-between" mb="sm">
                <Text fz="xs" c="dimmed">
                  {t("dashboard.optimalWithValue", { value: item.optimal_inventory })}
                </Text>
                <Text fz="xs" c="dimmed">
                  {formatMoney(item.amount * item.unit_value)}
                </Text>
              </Group>

              <StockStatusBadge row={row} thresholds={thresholds} fullWidth />
            </Card>
          );
        })
      )}
    </div>
  );
}
