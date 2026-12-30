import type { EntryType } from "@shared/entry-types";
import { useMutation } from "@tanstack/react-query";
import { useOrgQuery } from "@/hooks/useOrgQuery";
import { useSavingMutation } from "@/hooks/useSavingMutation";
import { request } from "@/lib/api";
import { getLogPeriodBounds, type LogDateBounds, type LogPeriod } from "@/lib/logPeriod";
import { LEDGER_KEYS, queryKeys } from "@/lib/queryKeys";
import type { Category, Item, Project, TransactionLog } from "@/types/inventory";

export function useItems() {
  return useOrgQuery<Item[]>(queryKeys.items, "/inventory");
}

export function useProjects() {
  return useOrgQuery<Project[]>(queryKeys.projects, "/projects");
}

export function useCategories() {
  return useOrgQuery<Category[]>(queryKeys.categories, "/categories");
}

/** Fails with an ApiError; status 404 means no item has this code. */
export function useLookupItemByCode() {
  return useMutation({
    mutationFn: (code: string) => request<Item>(`/inventory/items/${encodeURIComponent(code)}`),
  });
}

interface CheckoutResult {
  total_unique_items: number;
  total_quantity: number;
}

export function useCheckoutItemsBatch() {
  return useSavingMutation({
    save: (batch: { project_id: string; items: { item_code: string; quantity: number }[] }) =>
      request<CheckoutResult>("/inventory/checkout-batch", { method: "POST", body: batch }),
    invalidates: LEDGER_KEYS,
  });
}

export function useReturnItem() {
  return useSavingMutation({
    save: (entry: { project_id: string; item_code: string; quantity: number }) =>
      request("/inventory/return", { method: "POST", body: entry }),
    invalidates: LEDGER_KEYS,
  });
}

interface ItemProjectAllocation {
  project_id: string;
  project_name: string;
  allocated_quantity: number;
}

export function useItemReturnAllocations(itemCode?: string) {
  return useOrgQuery<ItemProjectAllocation[]>(
    queryKeys.returnAllocations,
    `/inventory/returns/allocations?${new URLSearchParams({ itemCode: itemCode ?? "" })}`,
    { params: [itemCode], enabled: !!itemCode },
  );
}

interface TransactionLogFilters {
  period?: LogPeriod;
  type?: TransactionLog["transaction_type"];
  entryTypes?: EntryType[];
  category?: string;
  projectId?: string;
}

function logParams({ type, entryTypes = [], category, projectId }: TransactionLogFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  // Repeated key rather than a joined string so the server reads it as a list.
  for (const entryType of entryTypes) params.append("entryType", entryType);
  if (category) params.set("category", category);
  if (projectId) params.set("projectId", projectId);
  return params;
}

export function useTransactionLogs(filters: TransactionLogFilters = {}) {
  return useOrgQuery<TransactionLog[]>(
    queryKeys.transactionLogs,
    () => {
      const params = logParams(filters);
      if (filters.period) {
        const bounds = getLogPeriodBounds(filters.period);
        params.set("startDate", bounds.startInclusive);
        params.set("endDate", bounds.endExclusive);
      }
      return `/inventory/logs?${params}`;
    },
    { params: [filters] },
  );
}

export function useTransactionLogDateBounds(filters: TransactionLogFilters = {}) {
  return useOrgQuery<LogDateBounds>(
    queryKeys.transactionLogDateBounds,
    `/inventory/logs/date-bounds?${logParams(filters)}`,
    { params: [filters] },
  );
}

/** The server accepts only these two fields: stock is derived from the others. */
export function useUpdateTransactionLog() {
  return useSavingMutation({
    save: ({ id, ...updates }: { id: string; project_id?: string | null; created_at?: string }) =>
      request(`/inventory/logs/${id}`, { method: "PATCH", body: updates }),
    invalidates: LEDGER_KEYS,
    saved: "misc.logUpdated",
  });
}
