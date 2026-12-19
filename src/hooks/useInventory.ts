import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { notifications } from "@mantine/notifications";
import { getLogPeriodBounds, type LogDateBounds, type LogPeriod } from "@/lib/logPeriod";
import { useAuth } from "@/contexts/AuthContext";
import { queryKeys } from "@/lib/queryKeys";
import { REQUEST_TIMEOUT_MS, errorMessage, failWithServerReason } from "@/lib/api";
import type {
  ABCThresholds,
  AlertKind,
  Category,
  Item,
  Location,
  Project,
  TransactionLog,
} from "@/types/inventory";

async function fetchQuery<T>(url: string, signal: AbortSignal | undefined, fallback: string): Promise<T> {
  const deadline = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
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

export function useItems() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.items.for(currentOrg?.id),
    queryFn: ({ signal }) => {
      if (!currentOrg) return Promise.resolve([]);
      return fetchQuery<Item[]>(`/api/inventory?orgId=${currentOrg.id}`, signal, "Failed to fetch items");
    },
    enabled: !!currentOrg,
  });
}

export function useProjects() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.projects.for(currentOrg?.id),
    queryFn: ({ signal }) => {
      if (!currentOrg) return Promise.resolve([]);
      return fetchQuery<Project[]>(
        `/api/projects?orgId=${currentOrg.id}`,
        signal,
        "Failed to fetch projects",
      );
    },
    enabled: !!currentOrg,
  });
}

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

/** The filters that are not a date range; the log list and its date bounds both send these. */
function appendLogFilters(params: URLSearchParams, filters?: TransactionLogFilters) {
  if (filters?.type) params.set("type", filters.type);
  if (filters?.entryType) params.set("entryType", filters.entryType);
  // Repeated key rather than a joined string so the server reads it as a list.
  for (const entryType of filters?.entryTypes ?? []) params.append("entryType", entryType);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.projectId) params.set("projectId", filters.projectId);
  if (filters?.itemCode) params.set("itemCode", filters.itemCode);
  if (filters?.userId) params.set("userId", filters.userId);
}

export function useTransactionLogs(filters?: TransactionLogFilters) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.transactionLogs.for(currentOrg?.id, filters),
    queryFn: async ({ signal }) => {
      if (!currentOrg) return [];
      const params = new URLSearchParams({ orgId: currentOrg.id });
      if (filters?.period) {
        // A LogPeriod is a pair of inclusive local calendar days, and the end has
        // to be made exclusive for the server to include it: comparing lte against
        // the end day's own 00:00 excluded all of that day, so today..today
        // returned nothing at all.
        //
        // True instants, because `created_at` is `timestamptz` (migration 0005):
        // the browser's local midnight and the stored instants are then the same
        // kind of value, so a row shown as 6 PM on the 11th filters under the 11th.
        const bounds = getLogPeriodBounds(filters.period);
        params.set("startDate", bounds.startInclusive);
        params.set("endDate", bounds.endExclusive);
      }
      appendLogFilters(params, filters);

      return fetchQuery<TransactionLog[]>(`/api/inventory/logs?${params}`, signal, "Failed to fetch logs");
    },
    enabled: !!currentOrg,
  });
}

export function useSettings() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.settings.for(currentOrg?.id),
    queryFn: async ({ signal }) => {
      if (!currentOrg) return null;
      return fetchQuery<Record<string, unknown>>(
        `/api/settings?orgId=${currentOrg.id}`,
        signal,
        "Failed to fetch settings",
      );
    },
    enabled: !!currentOrg,
  });
}

export function useCategories() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.categories.for(currentOrg?.id),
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

export function useLocations() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.locations.for(currentOrg?.id),
    queryFn: ({ signal }) => {
      if (!currentOrg) return Promise.resolve([]);
      return fetchQuery<Location[]>(
        `/api/locations?orgId=${currentOrg.id}`,
        signal,
        "Failed to fetch locations",
      );
    },
    enabled: !!currentOrg,
  });
}

export function useCreateLocation() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: async (location: any) => {
      if (!currentOrg) throw new Error(i18n.t("misc.noOrganization"));
      const res = await fetch("/api/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...location, organizationId: currentOrg.id }),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to create location");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.locations.all });
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.locationCreated"),
        color: "green",
      });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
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
      await queryClient.cancelQueries({ queryKey: queryKeys.locations.all });
      const previous = queryClient.getQueriesData({ queryKey: queryKeys.locations.all });
      queryClient.setQueriesData<Array<{ id: string } & Record<string, unknown>>>(
        { queryKey: queryKeys.locations.all },
        (old) => old?.map((row) => (row.id === id ? { ...row, ...updates } : row)),
      );
      return { previous };
    },
    onSuccess: () => {
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.locationUpdated"),
        color: "green",
      });
    },
    onError: (error: unknown, _vars, context) => {
      context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(error), color: "red" });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.locations.all });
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
      await queryClient.cancelQueries({ queryKey: queryKeys.locations.all });
      const previous = queryClient.getQueriesData({ queryKey: queryKeys.locations.all });
      queryClient.setQueriesData<Array<{ id: string } & Record<string, unknown>>>(
        { queryKey: queryKeys.locations.all },
        (old) => old?.filter((row) => row.id !== id),
      );
      return { previous };
    },
    onSuccess: () => {
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.locationDeleted"),
        color: "green",
      });
    },
    onError: (error: unknown, _id, context) => {
      context?.previous.forEach(([key, value]) => queryClient.setQueryData(key, value));
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(error), color: "red" });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.locations.all });
    },
  });
}

// A scan is an imperative lookup of one code at the moment the trigger fires,
// which is a mutation, not a query. It was written as a permanently disabled
// query with a hand-rolled queryKey, and its only caller already awaits
// mutateAsync(code).
export function useLookupItemByCode() {
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: async (code: string) => {
      if (!currentOrg || !code) return null;
      const res = await fetch(`/api/inventory/items/${encodeURIComponent(code)}?orgId=${currentOrg.id}`);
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
      if (!currentOrg) throw new Error(i18n.t("misc.noOrganization"));
      const res = await fetch("/api/inventory/checkout-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, project_id, organizationId: currentOrg.id }),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to checkout items");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.items.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactionLogs.all });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
    },
  });
}
export function useReturnItem() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: async (data: any) => {
      if (!currentOrg) throw new Error(i18n.t("misc.noOrganization"));
      const res = await fetch("/api/inventory/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, organizationId: currentOrg.id }),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to process return");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.items.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactionLogs.all });
      // A return is the one write that changes what is still outstanding, so
      // the allocation query has to be re-read. Without this the scanner kept
      // offering the pre-return quantity: returning 30 of 80 left the Select
      // reading "80 allocated" and the confirm button enabled, and the server
      // then refused it with "Cannot return 80 of FST-0041: 50 outstanding".
      // The panel never self-corrected, so the operator's only way out was a
      // reload.
      queryClient.invalidateQueries({ queryKey: queryKeys.returnAllocations.all });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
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
    queryKey: queryKeys.returnAllocations.for(currentOrg?.id, itemCode),
    queryFn: async ({ signal }) => {
      if (!currentOrg || !itemCode) return [];
      const params = new URLSearchParams({ orgId: currentOrg.id, itemCode });
      return fetchQuery<ItemProjectAllocation[]>(
        `/api/inventory/returns/allocations?${params}`,
        signal,
        "Failed to fetch return allocations",
      );
    },
    enabled: !!currentOrg && !!itemCode,
  });
}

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
      queryClient.invalidateQueries({ queryKey: queryKeys.transactionLogs.all });
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.logUpdated"),
        color: "green",
      });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
    },
  });
}
// Bounds are the earliest and latest log the *current filters* can reach, so
// the period picker offers a range that actually contains records. Passing the
// non-date filters is what makes that true; ignoring them would advertise
// dates the filtered list cannot show.
export function useTransactionLogDateBounds(filters?: TransactionLogFilters) {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.transactionLogDateBounds.for(currentOrg?.id, filters),
    queryFn: async ({ signal }) => {
      if (!currentOrg) return null;
      const params = new URLSearchParams({ orgId: currentOrg.id });
      appendLogFilters(params, filters);
      return fetchQuery<LogDateBounds>(
        `/api/inventory/logs/date-bounds?${params}`,
        signal,
        "Failed to fetch date bounds",
      );
    },
    enabled: !!currentOrg,
  });
}
export function useABCThresholds() {
  const { currentOrg } = useAuth();
  return useQuery({
    queryKey: queryKeys.abcThresholds.for(currentOrg?.id),
    queryFn: ({ signal }) => {
      if (!currentOrg) return Promise.resolve(null);
      return fetchQuery<ABCThresholds>(
        `/api/settings/abc-thresholds?orgId=${currentOrg.id}`,
        signal,
        "Failed to fetch ABC thresholds",
      );
    },
    enabled: !!currentOrg,
  });
}

export function useUpdateABCThresholds() {
  const queryClient = useQueryClient();
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: async (thresholds: any) => {
      if (!currentOrg) throw new Error(i18n.t("misc.noOrganization"));
      const res = await fetch("/api/settings/abc-thresholds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...thresholds, organizationId: currentOrg.id }),
      });
      if (!res.ok) await failWithServerReason(res, "Failed to update ABC thresholds");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.abcThresholds.all });
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.abcUpdated"),
        color: "green",
      });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
    },
  });
}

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
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.all });
      notifications.show({
        title: i18n.t("misc.success"),
        message: i18n.t("misc.projectLabelUpdated"),
        color: "green",
      });
    },
    onError: (e: any) => {
      notifications.show({ title: i18n.t("misc.error"), message: e.message, color: "red" });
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
    queryKey: queryKeys.emailSettings.for(currentOrg?.id),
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
      queryClient.invalidateQueries({ queryKey: queryKeys.emailSettings.all });
      // The alert grid's Email switches depend on the recipient.
      queryClient.invalidateQueries({ queryKey: queryKeys.alertSettings.all });
      notifications.show({
        title: i18n.t("misc.saved"),
        message: i18n.t("misc.emailSettingsUpdated"),
        color: "green",
      });
    },
    onError: (e: unknown) => {
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(e), color: "red" });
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
    queryKey: queryKeys.smsSettings.for(currentOrg?.id),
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
      queryClient.invalidateQueries({ queryKey: queryKeys.smsSettings.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.alertSettings.all });
      notifications.show({
        title: i18n.t("misc.saved"),
        message: i18n.t("misc.smsSettingsUpdated"),
        color: "green",
      });
    },
    onError: (e: unknown) => {
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(e), color: "red" });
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
    queryKey: queryKeys.alertSettings.for(currentOrg?.id),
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
      queryClient.invalidateQueries({ queryKey: queryKeys.alertSettings.all });
      notifications.show({
        title: i18n.t("misc.saved"),
        message: i18n.t("misc.alertSettingsUpdated"),
        color: "green",
      });
    },
    onError: (e: unknown) => {
      notifications.show({ title: i18n.t("misc.error"), message: errorMessage(e), color: "red" });
    },
  });
}
