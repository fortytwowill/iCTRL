import { Badge, type BadgeProps } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { STATUS_LABEL_KEYS, type ItemRow } from "@/components/dashboard/itemFilters";
import { lowStockLabelLevel } from "@/lib/stock";
import type { AbcThresholds, StockStatus } from "@shared/stock";

export const QUANTITY_COLORS: Record<StockStatus, string | undefined> = {
  out: "red",
  low: "orange",
  over: "orange",
  ok: undefined,
};

interface StockStatusBadgeProps {
  row: ItemRow;
  thresholds: AbcThresholds;
  fullWidth?: BadgeProps["fullWidth"];
}

export function StockStatusBadge({ row: { item, status }, thresholds, fullWidth }: StockStatusBadgeProps) {
  const { t } = useTranslation();
  return (
    <Badge
      size="sm"
      color={QUANTITY_COLORS[status] ?? "green"}
      variant={status === "low" || status === "over" ? "outline" : "filled"}
      fullWidth={fullWidth}
    >
      {status === "low"
        ? t("dashboard.lowStockThreshold", { threshold: lowStockLabelLevel(item, thresholds) })
        : t(STATUS_LABEL_KEYS[status])}
    </Badge>
  );
}
