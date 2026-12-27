import { Card, Group, Skeleton, Text } from "@mantine/core";
import { AlertTriangle, Package, TrendingDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/dashboard/formatMoney";
import type { ItemRow } from "@/components/dashboard/itemFilters";
import styles from "@/components/ui/dashboard.module.css";
import type { StockStatus } from "@shared/stock";

export function StatTiles({ rows, isLoading }: { rows: readonly ItemRow[]; isLoading: boolean }) {
  const { t } = useTranslation();
  const count = (status: StockStatus) => rows.filter((row) => row.status === status).length;
  const totalValue = rows.reduce((sum, { item }) => sum + item.amount * item.unit_value, 0);

  return (
    <div className={styles.stats}>
      <Card withBorder padding="md" radius="md">
        <Group justify="space-between" mb="xs">
          <Text fz="sm" fw={500} c="dimmed">
            {t("dashboard.totalItems")}
          </Text>
          <Package size={16} color="var(--mantine-color-blue-filled)" />
        </Group>
        <Skeleton visible={isLoading} w="fit-content" miw={48}>
          <Text fz="xl" fw={700}>
            {rows.length}
          </Text>
        </Skeleton>
      </Card>

      <Card withBorder padding="md" radius="md" className={styles.wide}>
        <Group justify="space-between" mb="xs">
          <Text fz="sm" fw={500} c="dimmed">
            {t("dashboard.stockWarnings")}
          </Text>
          <TrendingDown size={16} color="var(--mantine-color-orange-filled)" />
        </Group>
        <Group gap="xl">
          <div>
            <Text fz="xs" c="dimmed" mb={2}>
              {t("dashboard.lowStock")}
            </Text>
            <Skeleton visible={isLoading} w="fit-content" miw={48}>
              <Text fz="xl" fw={700} c="orange">
                {count("low")}
              </Text>
            </Skeleton>
          </div>
          <div
            style={{
              width: 1,
              height: 32,
              backgroundColor: "var(--mantine-color-default-border)",
            }}
          />
          <div>
            <Text fz="xs" c="dimmed" mb={2}>
              {t("dashboard.overstock")}
            </Text>
            <Skeleton visible={isLoading} w="fit-content" miw={48}>
              <Text fz="xl" fw={700} c="orange">
                {count("over")}
              </Text>
            </Skeleton>
          </div>
        </Group>
      </Card>

      <Card withBorder padding="md" radius="md">
        <Group justify="space-between" mb="xs">
          <Text fz="sm" fw={500} c="dimmed">
            {t("dashboard.outOfStock")}
          </Text>
          <AlertTriangle size={16} color="var(--mantine-color-red-filled)" />
        </Group>
        <Skeleton visible={isLoading} w="fit-content" miw={48}>
          <Text fz="xl" fw={700} c="red">
            {count("out")}
          </Text>
        </Skeleton>
      </Card>

      <Card withBorder padding="md" radius="md">
        <Group justify="space-between" mb="xs">
          <Text fz="sm" fw={500} c="dimmed">
            {t("dashboard.totalValue")}
          </Text>
          <Package size={16} color="var(--mantine-color-green-filled)" />
        </Group>
        <Skeleton visible={isLoading} w="fit-content" miw={48}>
          <Text fz="xl" fw={700} c="green">
            {formatMoney(totalValue)}
          </Text>
        </Skeleton>
      </Card>
    </div>
  );
}
