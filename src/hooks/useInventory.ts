import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import {
 getLogPeriodDayBounds,
 type LogDateBounds,
 type LogPeriod,
} from "@/lib/logPeriod";
import { useAuth } from "@/contexts/AuthContext";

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
async function failWithServerReason(res: Response, fallback: string): Promise<never> {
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

export interface ItemProjectAllocation {
 project_id: string;
 allocated_quantity: number;
}

// Items
export function useItems() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["items", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/inventory?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch items");
 return res.json();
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
 mutationFn: async ({ item_code, updates }: { item_code: string; updates: any }) => {
 const res = await fetch(`/api/inventory/items/${encodeURIComponent(item_code)}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update item");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 notifications.show({ title: "Success", message: "Item updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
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
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["items"] });
 notifications.show({ title: "Success", message: "Item deleted", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

// Projects
export function useProjects() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["projects", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/projects?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch projects");
 return res.json();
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
 mutationFn: async ({ id, updates }: { id: string; updates: any }) => {
 const res = await fetch(`/api/projects/${id}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) await failWithServerReason(res, "Failed to update project");
 return res.json();
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["projects"] });
 notifications.show({ title: "Success", message: "Project updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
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
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["projects"] });
 notifications.show({ title: "Success", message: "Project deleted", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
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
 queryFn: async () => {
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

 const res = await fetch(`/api/inventory/logs?${params}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch logs");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Settings
export function useSettings() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["settings", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return null;
 const res = await fetch(`/api/settings?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch settings");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Categories
export function useCategories() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["categories", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 // The catalogue route, not /api/inventory/categories. That one returns the
 // bare category strings currently in use, while every consumer here reads
 // `category.name` — so each Select option came out as { value: undefined },
 // and Mantine threw "Each option must have value property", taking the
 // whole Dashboard and Output Log pages down with it.
 const res = await fetch(`/api/categories`, { credentials: "include" });
 if (!res.ok) await failWithServerReason(res, "Failed to fetch categories");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Vendors
export function useVendors() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["vendors", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/vendors?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch vendors");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Locations
export function useLocations() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["locations", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/locations?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch locations");
 return res.json();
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
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["locations"] });
 notifications.show({ title: "Success", message: "Location updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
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
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["locations"] });
 notifications.show({ title: "Success", message: "Location deleted", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}

// Serial Numbers
export function useSerialNumbers() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["serials", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/serial-batch/serials?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch serials");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Batch Lots
export function useBatchLots() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["batches", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/serial-batch/batches?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch batches");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Purchase Orders
export function usePurchaseOrders() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["purchaseOrders", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/purchase-orders?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch POs");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}

// Scheduled Reports
export function useScheduledReports() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["scheduledReports", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return [];
 const res = await fetch(`/api/scheduled-reports?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch reports");
 return res.json();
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
 queryFn: async () => {
 if (!currentOrg || !itemCode) return [];
 const params = new URLSearchParams({ orgId: currentOrg.id, itemCode });
 const res = await fetch(`/api/inventory/returns/allocations?${params}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch return allocations");
 return res.json();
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
 queryFn: async () => {
 if (!currentOrg) return null;
 const params = new URLSearchParams({ orgId: currentOrg.id });
 if (filters?.type) params.set("type", filters.type);
 if (filters?.entryType) params.set("entryType", filters.entryType);
 for (const entryType of filters?.entryTypes ?? []) params.append("entryType", entryType);
 if (filters?.category) params.set("category", filters.category);
 if (filters?.projectId) params.set("projectId", filters.projectId);
 if (filters?.itemCode) params.set("itemCode", filters.itemCode);
 if (filters?.userId) params.set("userId", filters.userId);
 const res = await fetch(`/api/inventory/logs/date-bounds?${params}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch date bounds");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}
// ABC Thresholds
export function useABCThresholds() {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["abcThresholds", currentOrg?.id],
 queryFn: async () => {
 if (!currentOrg) return null;
 const res = await fetch(`/api/settings/abc-thresholds?orgId=${currentOrg.id}`);
 if (!res.ok) await failWithServerReason(res, "Failed to fetch ABC thresholds");
 return res.json();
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
 mutationFn: async (values: { resendApiKey?: string; from?: string }) => {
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
 notifications.show({ title: "Saved", message: "Email settings updated", color: "green" });
 },
 onError: (e: any) => {
 notifications.show({ title: "Error", message: e.message, color: "red" });
 },
 });
}
