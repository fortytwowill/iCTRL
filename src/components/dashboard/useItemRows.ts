import { useMemo } from "react";
import type { ItemRow } from "@/components/dashboard/itemFilters";
import { useItems } from "@/hooks/useInventory";
import { useABCThresholds } from "@/hooks/useOrgSettings";
import { itemStockStatus } from "@/lib/stock";
import { DEFAULT_ABC_THRESHOLDS } from "@shared/stock";

export function useItemRows() {
  const itemsQuery = useItems();
  const thresholdsQuery = useABCThresholds();
  const items = itemsQuery.data;
  const thresholds = thresholdsQuery.data ?? DEFAULT_ABC_THRESHOLDS;

  const rows = useMemo<ItemRow[]>(
    () => (items ?? []).map((item) => ({ item, status: itemStockStatus(item, thresholds) })),
    [items, thresholds],
  );

  return {
    rows,
    thresholds,
    isLoading: itemsQuery.isLoading || thresholdsQuery.isLoading,
    queries: [itemsQuery, thresholdsQuery],
  };
}
