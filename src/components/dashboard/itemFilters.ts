import type { TFunction } from "i18next";
import type { Item } from "@/types/inventory";
import type { StockStatus } from "@shared/stock";

export interface ItemRow {
  item: Item;
  status: StockStatus;
}

export interface ItemFilterState {
  search: string;
  category: string;
  abc: string;
  stock: StockStatus | "";
  locationId: string;
}

export const NO_ITEM_FILTERS: ItemFilterState = { search: "", category: "", abc: "", stock: "", locationId: "" };

export const STATUS_LABEL_KEYS: Record<StockStatus, string> = {
  ok: "dashboard.inStock",
  low: "dashboard.lowStock",
  out: "dashboard.outOfStock",
  over: "dashboard.overstock",
};

/** The one dashboard filter kept in the address bar, so a link can open a filtered dashboard. */
export const STOCK_FILTER_PARAM = "stock";

/** The dashboard search query kept in the address bar, so a link can open a filtered dashboard. */
export const SEARCH_FILTER_PARAM = "q";

/** The stock filter's values in the address bar. Links to them are shared, so they keep their spelling. */
const STOCK_FILTER_VALUES: Record<StockStatus, string> = { ok: "ok", low: "low", out: "out", over: "overstock" };

export function stockFilterValue(status: StockStatus): string {
  return STOCK_FILTER_VALUES[status];
}

export function stockFilterPath(status: StockStatus): string {
  return `/?${STOCK_FILTER_PARAM}=${stockFilterValue(status)}`;
}

/** "" for a value the filter does not have: the address bar is outside input. */
export function stockFilterFromUrl(value: string | null): StockStatus | "" {
  const match = Object.entries(STOCK_FILTER_VALUES).find(([, text]) => text === value);
  return match ? (match[0] as StockStatus) : "";
}

export function hasActiveItemFilters({ search, ...choices }: ItemFilterState): boolean {
  return search.trim() !== "" || Object.values(choices).some(Boolean);
}

export function filterRows(rows: readonly ItemRow[], filters: ItemFilterState, t: TFunction): ItemRow[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(({ item, status }) => {
    if (filters.category && item.category !== filters.category) return false;
    if (filters.abc && item.abc_curve !== filters.abc) return false;
    if (filters.stock && status !== filters.stock) return false;
    if (filters.locationId && item.location_id !== filters.locationId) return false;
    if (words.length === 0) return true;
    const text = [
      item.item_code,
      item.vendors?.name,
      item.vendor_code,
      item.description,
      item.category,
      item.abc_curve,
      t(STATUS_LABEL_KEYS[status]),
      item.amount,
      item.initial_quantity,
      item.optimal_inventory,
      (item.amount * item.unit_value).toFixed(2),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
