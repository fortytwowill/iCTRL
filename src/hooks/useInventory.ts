import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import {
 getLogPeriodDayBounds,
 type LogDateBounds,
 type LogPeriod,
} from "@/lib/logPeriod";
import { useAuth } from "@/contexts/AuthContext";
import type {
  ABCThresholds,
  AlertKind,
 BatchLot,
 Category,
 Item,
 Location,
 Project,
 PurchaseOrder,
 SerialNumber,
 TransactionLog,
 Vendor,
} from "@/types/inventory";

/**
 * Fails with the server's own reason rather than a generic sentence.
 *
 * Every mutation in this file used to throw a fixed string, so the message the
 * API went to the trouble of writing never reached the user. A read-only
 * member saw "Failed to create item" instead of "Your role does not allow
 * changes in this organization"; a return of more than was outstanding saw
 * "Failed to process return" instead of "Cannot return 80 of FST-0041: 50
 * outstanding"; deleting a location still assigned to inventory saw "Failed to
 * delete location" instead of the list of items in the way.
 *
 * The fallback still applies when the body is empty or is not the `{ error }`
 * shape the API uses — an HTML error page from a proxy, for instance.
 */
export async function failWithServerReason(res: Response, fallback: string): Promise<never> {
  const reason = await res
    .json()
    .then((body: unknown) =>
      body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : null,
    )
    .catch(() => null);
  throw new Error(reason || fallback);
}

/** Every onError below reports this, whatever the mutation threw. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Bound on every list fetch: TanStack's signal cancels the request the moment
 * its key changes or the component unmounts (a filter click abandons the
 * previous query instead of racing it), and the timeout means a hung server
 * surfaces as an error the UI can show rather than a spinner that never ends.
 */
const QUERY_TIMEOUT_MS = 15_000;

async function fetchQuery<T>(
  url: string,
  signal: AbortSignal | undefined,
  fallback: string,
): Promise<T> {
  const deadline = AbortSignal.timeout(QUERY_TIMEOUT_MS);
  const res = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    credentials: "include",
  });
  if (!res.ok) await failWithServerReason(res, fallback);
  return (await res.json()) as T;
}

export interface ItemProjectAllocation {
 project_id: string;
 project_name: string;
 allocated_quantity: number;
}

// Items
export function useItems() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["items", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<Item[]>(`/api/inventory?orgId=${currentOrg.id}`, signal, "Failed to fetch items");
 },
 enabled: !!currentOrg,
 });
}

export function useCreateItem() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (item: any) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/inventory/items", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...item, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to create item");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 notifications.show({ title: "Success", message: "Item created", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

export function useUpdateItem() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async ({ item_code, updates }: { item_code: string; updates: Record<string, unknown> }) => {
 const res = await fetch(`/api/inventory/items/${encodeURIComponent(item_code)}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update item");
 return res.json();
 },
 // The row is patched in place before the request resolves, so the table
 // reflects the edit immediately; a failure restores the snapshot and the
 // settled invalidate re-syncs anything the round-trip changed server-side.
 onMutate: async ({ item_code, updates }) => {
 await queryClient.cancelQueries({ queryKey: ["items"] });
 const previous = queryClient.getQueriesData({ queryKey: ["items"] });
 queryClient.setQueriesData<Array<{ item_code: string } & Record<string, unknown>>>(
 { queryKey: ["items"] },
 (old) => old?.map((row) => (row.item_code === item_code ? { ...row, ...updates } : row)),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Item updated", color: "green" });
 },
 onError: (error: unknown, _vars, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 },
 });
}

export function useDeleteItem() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async (item_code: string) => {
 const res = await fetch(`/api/inventory/items/${encodeURIComponent(item_code)}`, { method: "DELETE" });
 if (!res.ok) await failWithServerReason(res, "Failed to delete item");
 },
 // The row leaves the table immediately; the server can still refuse (an
 // item with movement history answers 409), and the snapshot restore puts it
 // back together with the reason it stayed.
 onMutate: async (item_code) => {
 await queryClient.cancelQueries({ queryKey: ["items"] });
 const previous = queryClient.getQueriesData({ queryKey: ["items"] });
 queryClient.setQueriesData<Array<{ item_code: string } & Record<string, unknown>>>(
 { queryKey: ["items"] },
 (old) => old?.filter((row) => row.item_code !== item_code),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Item deleted", color: "green" });
 },
 onError: (error: unknown, _item_code, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 },
 });
}

// Projects
export function useProjects() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["projects", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<Project[]>(`/api/projects?orgId=${currentOrg.id}`, signal, "Failed to fetch projects");
 },
 enabled: !!currentOrg,
 });
}

export function useCreateProject() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (project: any) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/projects", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...project, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to create project");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["projects"] });
 notifications.show({ title: "Success", message: "Project created", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

export function useUpdateProject() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async ({ id, updates }: { id: string; updates: Record<string, unknown> }) => {
 const res = await fetch(`/api/projects/${id}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update project");
 return res.json();
 },
 // Same shape as useUpdateItem: patch the cached list first, restore the
 // snapshot if the server refuses.
 onMutate: async ({ id, updates }) => {
 await queryClient.cancelQueries({ queryKey: ["projects"] });
 const previous = queryClient.getQueriesData({ queryKey: ["projects"] });
 queryClient.setQueriesData<Array<{ project_id: string } & Record<string, unknown>>>(
 { queryKey: ["projects"] },
 (old) => old?.map((row) => (row.project_id === id ? { ...row, ...updates } : row)),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Project updated", color: "green" });
 },
 onError: (error: unknown, _vars, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["projects"] });
 },
 });
}

export function useDeleteProject() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async (id: string) => {
 const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
 if (!res.ok) await failWithServerReason(res, "Failed to delete project");
 },
 onMutate: async (id) => {
 await queryClient.cancelQueries({ queryKey: ["projects"] });
 const previous = queryClient.getQueriesData({ queryKey: ["projects"] });
 queryClient.setQueriesData<Array<{ project_id: string } & Record<string, unknown>>>(
 { queryKey: ["projects"] },
 (old) => old?.filter((row) => row.project_id !== id),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Project deleted", color: "green" });
 },
 onError: (error: unknown, _id, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["projects"] });
 },
 });
}

// Transaction Logs
// These are the *filters* the log pages build, not the shape of a log record.
// The snake_case names that used to live here (entry_type, item_code, …) are
// fields of TransactionLog in types/inventory.ts — a different type — and no
// caller ever passed them, so every filter below is camelCase like its callers.
export interface TransactionLogFilters {
 period?: LogPeriod;
 /** InputLogs shows only the restock side of the ledger. */
 type?: "restock" | "checkout";
 /** A single entry type, when the page filters down to one. */
 entryType?: string;
 /** A set of entry types; OutputLogs lists checkouts, returns and outbound
  * corrections together. */
 entryTypes?: ("checkout" | "return" | "adjustment_out")[];
 category?: string;
 projectId?: string;
 itemCode?: string;
 userId?: string;
}

export function useTransactionLogs(filters?: TransactionLogFilters) {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["transactionLogs", currentOrg?.id, filters],
 queryFn: async ({ signal }) => {
 if (!currentOrg) return [];
 const params = new URLSearchParams({ orgId: currentOrg.id });
 if (filters?.period) {
 // A LogPeriod is a pair of inclusive calendar days, and the end has to
 // be made exclusive for the server to include it: comparing lte against
 // the end day's own 00:00 excluded all of that day, so today..today
 // returned nothing at all.
 //
 // Day strings rather than instants, deliberately — see
 // getLogPeriodDayBounds for why the stored timestamps are not instants.
 const bounds = getLogPeriodDayBounds(filters.period);
 params.set("startDate", bounds.startDay);
 params.set("endDate", bounds.endDayExclusive);
 }
 if (filters?.type) params.set("type", filters.type);
 if (filters?.entryType) params.set("entryType", filters.entryType);
 // Repeated key rather than a joined string so the server reads it as a list.
 for (const entryType of filters?.entryTypes ?? []) params.append("entryType", entryType);
 if (filters?.category) params.set("category", filters.category);
 if (filters?.projectId) params.set("projectId", filters.projectId);
 if (filters?.itemCode) params.set("itemCode", filters.itemCode);
 if (filters?.userId) params.set("userId", filters.userId);

 return fetchQuery<TransactionLog[]>(`/api/inventory/logs?${params}`, signal, "Failed to fetch logs");
 },
 enabled: !!currentOrg,
 });
}

// Settings
export function useSettings() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["settings", currentOrg?.id],
 queryFn: async ({ signal }) => {
 if (!currentOrg) return null;
 return fetchQuery<Record<string, unknown>>(`/api/settings?orgId=${currentOrg.id}`, signal, "Failed to fetch settings");
 },
 enabled: !!currentOrg,
 });
}

// Categories
export function useCategories() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["categories", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 // The catalogue route, not /api/inventory/categories: consumers here read
 // `category.name`, and the bare-strings route made Mantine throw
 // "Each option must have value property".
 return fetchQuery<Category[]>(`/api/categories`, signal, "Failed to fetch categories");
 },
 enabled: !!currentOrg,
 });
}

// Vendors
export function useVendors() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["vendors", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<Vendor[]>(`/api/vendors?orgId=${currentOrg.id}`, signal, "Failed to fetch vendors");
 },
 enabled: !!currentOrg,
 });
}

// Locations
export function useLocations() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["locations", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<Location[]>(`/api/locations?orgId=${currentOrg.id}`, signal, "Failed to fetch locations");
 },
 enabled: !!currentOrg,
 });
}

export function useCreateLocation() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (location: any) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/locations", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...location, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to create location");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["locations"] });
 notifications.show({ title: "Success", message: "Location created", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

export function useUpdateLocation() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async ({ id, ...updates }: { id: string } & Record<string, unknown>) => {
 const res = await fetch(`/api/locations/${id}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update location");
 return res.json();
 },
 onMutate: async ({ id, ...updates }) => {
 await queryClient.cancelQueries({ queryKey: ["locations"] });
 const previous = queryClient.getQueriesData({ queryKey: ["locations"] });
 queryClient.setQueriesData<Array<{ id: string } & Record<string, unknown>>>(
 { queryKey: ["locations"] },
 (old) => old?.map((row) => (row.id === id ? { ...row, ...updates } : row)),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Location updated", color: "green" });
 },
 onError: (error: unknown, _vars, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["locations"] });
 },
 });
}

export function useDeleteLocation() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async (id: string) => {
 const res = await fetch(`/api/locations/${id}`, { method: "DELETE" });
 if (!res.ok) await failWithServerReason(res, "Failed to delete location");
 },
 // A delete the server refuses (a location inventory still points at answers
 // 409 with the blocking items) comes back on screen with the reason.
 onMutate: async (id) => {
 await queryClient.cancelQueries({ queryKey: ["locations"] });
 const previous = queryClient.getQueriesData({ queryKey: ["locations"] });
 queryClient.setQueriesData<Array<{ id: string } & Record<string, unknown>>>(
 { queryKey: ["locations"] },
 (old) => old?.filter((row) => row.id !== id),
 );
 return { previous };
 },
 onSuccess: () => {
 notifications.show({ title: "Success", message: "Location deleted", color: "green" });
 },
 onError: (error: unknown, _id, context) => {
 context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
 notifications.show({ title: "Error", message: errorMessage(error), color: "red" });
 },
 onSettled: () => {
 queryClient.invalidateQueries({ queryKey: ["locations"] });
 },
 });
}

// Serial Numbers
export function useSerialNumbers() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["serials", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<SerialNumber[]>(`/api/serial-batch/serials?orgId=${currentOrg.id}`, signal, "Failed to fetch serials");
 },
 enabled: !!currentOrg,
 });
}

// Batch Lots
export function useBatchLots() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["batches", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<BatchLot[]>(`/api/serial-batch/batches?orgId=${currentOrg.id}`, signal, "Failed to fetch batches");
 },
 enabled: !!currentOrg,
 });
}

// Purchase Orders
export function usePurchaseOrders() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["purchaseOrders", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<PurchaseOrder[]>(`/api/purchase-orders?orgId=${currentOrg.id}`, signal, "Failed to fetch POs");
 },
 enabled: !!currentOrg,
 });
}

// Scheduled Reports
export function useScheduledReports() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["scheduledReports", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve([]);
 return fetchQuery<Array<Record<string, unknown>>>(`/api/scheduled-reports?orgId=${currentOrg.id}`, signal, "Failed to fetch reports");
 },
 enabled: !!currentOrg,
 });
}
// Scanner helpers
// A scan is an imperative lookup of one code at the moment the trigger fires,
// which is a mutation, not a query. It was written as a permanently disabled
// query with a hand-rolled queryKey, and its only caller already awaits
// mutateAsync(code).
export function useLookupItemByCode() {
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (code: string) => {
 if (!currentOrg || !code) return null;
 const res = await fetch(
 `/api/inventory/items/${encodeURIComponent(code)}?orgId=${currentOrg.id}`
 );
 if (!res.ok) await failWithServerReason(res, `No item found for code ${code}`);
 return res.json();
 },
 });
}

export function useCheckoutItemsBatch() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 // The project travels with the batch. It was declared as a bare items
 // array, so the caller's project_id was dropped before the request was
 // built — and tying stock to the job that consumed it is the point of
 // checking out at all.
 mutationFn: async ({
 project_id,
 items,
 }: {
 project_id: string;
 items: { item_code: string; quantity: number }[];
 }) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/inventory/checkout-batch", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ items, project_id, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to checkout items");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 queryClient.invalidateQueries({ queryKey: ["transactionLogs"] });
 notifications.show({ title: "Success", message: "Items checked out", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}
// Returns
export function useReturnItem() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (data: any) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/inventory/return", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...data, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to process return");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 queryClient.invalidateQueries({ queryKey: ["transactionLogs"] });
 // A return is the one write that changes what is still outstanding, so
 // the allocation query has to be re-read. Without this the scanner kept
 // offering the pre-return quantity: returning 30 of 80 left the Select
 // reading "80 allocated" and the confirm button enabled, and the server
 // then refused it with "Cannot return 80 of FST-0041: 50 outstanding".
 // The panel never self-corrected, so the operator's only way out was a
 // reload.
 queryClient.invalidateQueries({ queryKey: ["returnAllocations"] });
 notifications.show({ title: "Success", message: "Return processed", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

// Scanner asks for the allocations of one scanned item, so the code is part of
// the request and the cache key. Without an item code there is nothing to ask
// for, which is why the query stays disabled rather than fetching every
// allocation in the org.
export function useItemReturnAllocations(itemCode?: string) {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["returnAllocations", currentOrg?.id, itemCode],
 queryFn: async ({ signal }) => {
 if (!currentOrg || !itemCode) return [];
 const params = new URLSearchParams({ orgId: currentOrg.id, itemCode });
 return fetchQuery<ItemProjectAllocation[]>(`/api/inventory/returns/allocations?${params}`, signal, "Failed to fetch return allocations");
 },
 enabled: !!currentOrg && !!itemCode,
 });
}
// Project helpers

// The org-configurable noun for "Projects" (some sites call them Jobs, Work
// Orders, Sites). Every caller destructures { data, isLoading }, so this is a
// query, not the id-to-name resolver a migration stub once put here.
//
// It reads the generic key-value settings map that GET /api/settings returns
// rather than a per-key endpoint, because that map is the only settings route
// the server actually defines (server/src/routes/settings.ts).
export const PROJECT_LABEL_KEY = "projectLabel";
export const DEFAULT_PROJECT_LABEL = "Projects";

export function useProjectLabel() {
 const settingsQuery = useSettings();
 const raw = settingsQuery.data?.[PROJECT_LABEL_KEY];
 return {
 ...settingsQuery,
 data: typeof raw === "string" && raw.trim() ? raw : DEFAULT_PROJECT_LABEL,
 };
}
// Transaction Logs
export function useUpdateTransactionLog() {
 const queryClient = useQueryClient();
 return useMutation({
 // The edit dialog sends the changed fields alongside the id rather than
 // nested under an `updates` key, so take the id out and PATCH the rest.
 mutationFn: async ({ id, ...updates }: { id: string } & Record<string, unknown>) => {
 const res = await fetch(`/api/inventory/logs/${id}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update transaction log");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["transactionLogs"] });
 notifications.show({ title: "Success", message: "Log updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}
// Transaction Log Date Bounds
// Bounds are the earliest and latest log the *current filters* can reach, so
// the period picker offers a range that actually contains records. Passing the
// non-date filters is what makes that true; ignoring them would advertise
// dates the filtered list cannot show.
export function useTransactionLogDateBounds(filters?: TransactionLogFilters) {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["transactionLogDateBounds", currentOrg?.id, filters],
 queryFn: async ({ signal }) => {
 if (!currentOrg) return null;
 const params = new URLSearchParams({ orgId: currentOrg.id });
 if (filters?.type) params.set("type", filters.type);
 if (filters?.entryType) params.set("entryType", filters.entryType);
 for (const entryType of filters?.entryTypes ?? []) params.append("entryType", entryType);
 if (filters?.category) params.set("category", filters.category);
 if (filters?.projectId) params.set("projectId", filters.projectId);
 if (filters?.itemCode) params.set("itemCode", filters.itemCode);
 if (filters?.userId) params.set("userId", filters.userId);
 return fetchQuery<LogDateBounds>(`/api/inventory/logs/date-bounds?${params}`, signal, "Failed to fetch date bounds");
 },
 enabled: !!currentOrg,
 });
}
// ABC Thresholds
export function useABCThresholds() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["abcThresholds", currentOrg?.id],
 queryFn: ({ signal }) => {
 if (!currentOrg) return Promise.resolve(null);
 return fetchQuery<ABCThresholds>(`/api/settings/abc-thresholds?orgId=${currentOrg.id}`, signal, "Failed to fetch ABC thresholds");
 },
 enabled: !!currentOrg,
 });
}

export function useUpdateABCThresholds() {
 const queryClient = useQueryClient();
 const { currentOrg } = useAuth();
 return useMutation({
 mutationFn: async (thresholds: any) => {
 if (!currentOrg) throw new Error("No organization selected");
 const res = await fetch("/api/settings/abc-thresholds", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...thresholds, organizationId: currentOrg.id }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update ABC thresholds");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["abcThresholds"] });
 notifications.show({ title: "Success", message: "ABC thresholds updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

// Project Label Update
export function useUpdateProjectLabel() {
 const queryClient = useQueryClient();
 return useMutation({
 // Takes the label itself: this renames the concept for the whole org, it
 // does not relabel one project. PUT /api/settings upserts the key-value
 // pairs it is given and leaves every other setting alone.
 mutationFn: async (label: string) => {
 const res = await fetch(`/api/settings`, {
 method: "PUT",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ [PROJECT_LABEL_KEY]: label }),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update project label");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["settings"] });
 notifications.show({ title: "Success", message: "Project label updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}
// --- Outbound email configuration ---

export interface EmailSettingsView {
  /** The stored key is never returned; only whether one exists. */
  hasResendApiKey: boolean;
  from?: string;
  /** Switches stock alert emails only; account mail always sends. */
  enabled: boolean;
  /** Every address receives every alert email. */
  alertRecipients: string[];
}

export function useEmailSettings() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["emailSettings", currentOrg?.id],
    queryFn: async (): Promise<EmailSettingsView> => {
      const res = await fetch("/api/settings/email", { credentials: "include" });
      if (!res.ok) await failWithServerReason(res, "Failed to fetch email settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateEmailSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: {
      resendApiKey?: string;
      from?: string;
      enabled?: boolean;
      alertRecipients?: string[];
    }) => {
      const res = await fetch("/api/settings/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to save email settings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["emailSettings"] });
      // The alert grid's Email switches depend on the recipient.
      queryClient.invalidateQueries({ queryKey: ["alertSettings"] });
      notifications.show({ title: "Saved", message: "Email settings updated", color: "green" });
    },
    onError: (e: unknown) => {
      notifications.show({ title: "Error", message: errorMessage(e), color: "red" });
    },
  });
}

// --- Outbound SMS (Twilio) ---

export interface SmsSettingsView {
  enabled: boolean;
  accountSid: string;
  fromNumber: string;
  /** Every number receives every alert text. */
  alertRecipients: string[];
  /** The stored token is never returned; only whether one exists. */
  hasAuthToken: boolean;
}

export function useSmsSettings() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["smsSettings", currentOrg?.id],
    queryFn: async (): Promise<SmsSettingsView> => {
      const res = await fetch("/api/settings/sms", { credentials: "include" });
      if (!res.ok) await failWithServerReason(res, "Failed to fetch SMS settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateSmsSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: {
      enabled?: boolean;
      accountSid?: string;
      authToken?: string;
      fromNumber?: string;
      alertRecipients?: string[];
    }) => {
      const res = await fetch("/api/settings/sms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to save SMS settings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["smsSettings"] });
      queryClient.invalidateQueries({ queryKey: ["alertSettings"] });
      notifications.show({ title: "Saved", message: "SMS settings updated", color: "green" });
    },
    onError: (e: unknown) => {
      notifications.show({ title: "Error", message: errorMessage(e), color: "red" });
    },
  });
}

// --- Stock alerts ---

export interface AlertSettingsView {
  rules: Record<AlertKind, { email: boolean; sms: boolean }>;
  /** An alert recipient is set and a mail transport exists. */
  emailReady: boolean;
  /** Twilio is switched on and complete. */
  smsReady: boolean;
}

export function useAlertSettings() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: ["alertSettings", currentOrg?.id],
    queryFn: async (): Promise<AlertSettingsView> => {
      const res = await fetch("/api/settings/alerts", { credentials: "include" });
      if (!res.ok) await failWithServerReason(res, "Failed to fetch alert settings");
      return res.json();
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateAlertSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rules: AlertSettingsView["rules"]) => {
      const res = await fetch("/api/settings/alerts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rules }),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to save alert settings");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["alertSettings"] });
      notifications.show({ title: "Saved", message: "Alert settings updated", color: "green" });
    },
    onError: (e: unknown) => {
      notifications.show({ title: "Error", message: errorMessage(e), color: "red" });
    },
  });
}
