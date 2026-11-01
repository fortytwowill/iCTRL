import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  BatchCheckoutInputItem,
  Item,
  Project,
  ScannedCheckoutItem,
  TransactionLog,
  Settings,
  ABCThresholds,
  Category,
  Vendor,
  InventoryAlert,
  SerialNumber,
  BatchLot,
  PurchaseOrder,
  POLineItem,
  Location,
  ItemBundle,
  ScheduledReport,
} from "@/types/inventory";
import { notifications } from "@mantine/notifications";
import { useAuth } from "@/contexts/AuthContext";
import {
  getLogPeriodBounds,
  type LogDateBounds,
  type LogPeriod,
} from "@/lib/logPeriod";

export interface ItemProjectAllocation {
  project_id: string;
  project_name: string;
  is_active: boolean;
  allocated_quantity: number;
}

function isMissingIsActiveColumnError(error: { message?: string } | null | undefined): boolean {
  const message = error?.message?.toLowerCase() || "";
  return message.includes("is_active") && message.includes("column");
}

async function getCurrentOrganizationId() {
  const { data, error } = await supabase.rpc("get_current_organization_id");
  if (error) throw error;
  if (!data) throw new Error("No organization found");
  return data as string;
}

// Items
export function useItems() {
  return useQuery({
    queryKey: ["items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("*, vendors(id, name, contact_info), locations(id, name)")
        .order("item_code");
      if (error) throw error;
      return data as Item[];
    },
  });
}

export function useCreateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item: Omit<Item, "created_at" | "updated_at">) => {
      const { vendors: _vendors, ...itemPayload } = item;
      // Trim text fields
      const trimmedItem = {
        ...itemPayload,
        item_code: itemPayload.item_code.trim(),
        vendor_code: itemPayload.vendor_code?.trim() || null,
        vendor_id: itemPayload.vendor_id ?? null,
        description: itemPayload.description.trim(),
        // Set amount = initial_quantity for new items
        amount: itemPayload.initial_quantity,
      };

      const { data, error } = await supabase.from("items").insert(trimmedItem).select().single();
      if (error) throw error;

      // Log the initial stock entry with the current user's id
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("transaction_logs").insert({
        user_id: user?.id ?? null,
        project_id: null,
        item_code: trimmedItem.item_code,
        quantity: trimmedItem.initial_quantity,
        transaction_type: "restock",
        entry_type: "added_item",
      });

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      notifications.show({ color: "green", title: "Success", message: "Item created successfully" });
    },
    onError: (error) => {
      const msg = error.message || "";
      if (msg.toLowerCase().includes("plan item limit reached")) {
        notifications.show({ color: "red", title: "Error", message: "Plan item limit reached. Upgrade your plan to add more items." });
        return;
      }
      notifications.show({ color: "red", title: "Error", message: `Failed to create item: ${msg}` });
    },
  });
}

export function useUpdateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      original_item_code,
      ...updates
    }: Partial<Item> & { original_item_code: string }) => {
      const { vendors: _vendors, ...safeUpdates } = updates;
      // Trim text fields if present
      const trimmedUpdates = {
        ...safeUpdates,
        ...(safeUpdates.item_code && { item_code: safeUpdates.item_code.trim() }),
        ...(safeUpdates.vendor_code !== undefined && {
          vendor_code: safeUpdates.vendor_code?.trim() || null
        }),
        ...(safeUpdates.description && { description: safeUpdates.description.trim() }),
        ...(safeUpdates.vendor_id !== undefined && { vendor_id: safeUpdates.vendor_id || null }),
      };

      const { data, error } = await supabase
        .from("items")
        .update(trimmedUpdates)
        .eq("item_code", original_item_code)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      notifications.show({ color: "green", title: "Success", message: "Item updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update item: ${error.message}` }),
  });
}

export function useDeleteItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item_code: string) => {
      const { error } = await supabase.from("items").delete().eq("item_code", item_code);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      notifications.show({ color: "green", title: "Success", message: "Item deleted successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to delete item: ${error.message}` }),
  });
}

// Restock Item - increments both amount AND restock_level, creates log with entry_type = "restock"
export function useRestockItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      item_code,
      quantity,
    }: {
      item_code: string;
      quantity: number;
    }) => {
      // First get current item
      const { data: item, error: itemError } = await supabase
        .from("items")
        .select("amount, restock_level")
        .eq("item_code", item_code)
        .single();

      if (itemError) throw itemError;

      // Update stock: increment both amount AND restock_level
      const newAmount = item.amount + quantity;
      const newRestockLevel = (item.restock_level || 0) + quantity;

      const { error: updateError } = await supabase
        .from("items")
        .update({
          amount: newAmount,
          restock_level: newRestockLevel,
        })
        .eq("item_code", item_code);

      if (updateError) throw updateError;

      // Log the restock with the current user's id
      const { data: { user } } = await supabase.auth.getUser();
      const { error: logError } = await supabase
        .from("transaction_logs")
        .insert({
          user_id: user?.id ?? null,
          project_id: null,
          item_code,
          quantity,
          transaction_type: "restock",
          entry_type: "restock",
        });
      if (logError) throw logError;

      return { newAmount, newRestockLevel };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      notifications.show({ color: "green", title: "Success", message: `Stock updated to ${data.newAmount} units` });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Restock failed: ${error.message}` }),
  });
}

// Projects
export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .order("project_name");
      if (error) throw error;
      return data as Project[];
    },
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (project: Omit<Project, "project_id" | "created_at" | "updated_at">) => {
      const payload = {
        project_name: project.project_name.trim(),
        is_active: project.is_active ?? true,
      };
      const { data, error } = await supabase.from("projects").insert(payload).select().single();
      if (!error) return data;

      // Backward-compatible fallback for databases where is_active migration is not applied yet.
      if (isMissingIsActiveColumnError(error)) {
        const fallback = await supabase
          .from("projects")
          .insert({ project_name: payload.project_name })
          .select()
          .single();
        if (fallback.error) throw fallback.error;
        return fallback.data;
      }

      throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      notifications.show({ color: "green", title: "Success", message: "Project created successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to create project: ${error.message}` }),
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ project_id, ...updates }: Partial<Project> & { project_id: string }) => {
      const payload = {
        ...updates,
        ...(updates.project_name !== undefined && { project_name: updates.project_name.trim() }),
      };
      const { data, error } = await supabase
        .from("projects")
        .update(payload)
        .eq("project_id", project_id)
        .select()
        .single();
      if (!error) return data;

      // Backward-compatible fallback for databases where is_active migration is not applied yet.
      if (isMissingIsActiveColumnError(error)) {
        const { is_active: _isActive, ...fallbackPayload } = payload;
        const fallback = await supabase
          .from("projects")
          .update(fallbackPayload)
          .eq("project_id", project_id)
          .select()
          .single();
        if (fallback.error) throw fallback.error;
        return fallback.data;
      }

      throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      notifications.show({ color: "green", title: "Success", message: "Project updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update project: ${error.message}` }),
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (project_id: string) => {
      const { error } = await supabase.from("projects").delete().eq("project_id", project_id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      notifications.show({ color: "green", title: "Success", message: "Project deleted successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to delete project: ${error.message}` }),
  });
}

// Transaction Logs with filters - "all"/empty values are treated as no filter.
// List windows and cursor pagination share one ORDER BY: created_at DESC, id DESC.
// The unique id tiebreak keeps offset list pages consistent with the keyset
// cursor; never replace it with a non-unique column pair.
export interface TransactionLogFilters {
  type?: 'checkout' | 'restock';
  entryType?: string;
  entryTypes?: ('added_item' | 'restock' | 'checkout' | 'return')[];
  category?: string;
  projectId?: string;
  period?: LogPeriod;
}

const TRANSACTION_LOG_PAGE_SIZE = 500;

function buildTransactionLogQuery(
  filters: TransactionLogFilters,
  projection: "rows" | "dates"
) {
  const category =
    filters.category && filters.category !== "" && filters.category !== "all"
      ? filters.category
      : undefined;

  // With an active category filter the items embed is !inner so nonmatching or
  // missing related items are excluded before pagination and availability,
  // exactly as the previous client-side post-fetch filter did.
  const table = supabase.from("transaction_logs");
  // Each .select call takes a plain literal branch so supabase-js generic
  // inference resolves per branch; the dates+category branch keeps
  // items!inner(category) because eq("items.category", …) needs the embed
  // in the select to restrict parent rows (PostgREST embedded filtering).
  let query;
  if (projection === "rows") {
    query = category
      ? table.select(`*,
        profile:profiles!transaction_logs_user_id_fkey(id, full_name),
        projects(*),
        items!inner(*, vendors(id, name, contact_info), locations(id, name))`)
      : table.select(`*,
        profile:profiles!transaction_logs_user_id_fkey(id, full_name),
        projects(*),
        items(*, vendors(id, name, contact_info), locations(id, name))`);
  } else {
    query = category
      ? table.select("created_at, items!inner(category)")
      : table.select("created_at");
  }

  if (filters.entryTypes && filters.entryTypes.length > 0) {
    query = query.in("entry_type", filters.entryTypes as readonly ("added_item" | "restock" | "checkout" | "return")[]);
  } else {
    if (filters.type) {
      query = query.eq("transaction_type", filters.type);
    }

    if (filters.entryType && filters.entryType !== "all") {
      query = query.eq("entry_type", filters.entryType as "added_item" | "restock" | "checkout" | "return");
    }
  }

  // Only filter by projectId if it's set and not empty
  if (filters.projectId && filters.projectId !== "" && filters.projectId !== "all") {
    query = query.eq("project_id", filters.projectId);
  }

  if (category) {
    query = query.eq("items.category", category);
  }

  return { query, category };
}

async function fetchTransactionLogPages(
  filters: TransactionLogFilters,
  signal: AbortSignal
): Promise<TransactionLog[]> {
  const periodBounds = filters.period ? getLogPeriodBounds(filters.period) : null;
  const rows: TransactionLog[] = [];
  let cursor: { created_at: string; id: string } | null = null;

  // Terminates on raw page emptiness only; every filter is applied server-side,
  // so a short-but-nonempty page never means "no more data".
  // Best-effort snapshot: rows written behind the cursor while paging may be
  // absent from this retrieval; a rerun picks them up.
  for (;;) {
    let query = buildTransactionLogQuery(filters, "rows").query;

    if (periodBounds) {
      query = query
        .gte("created_at", periodBounds.startInclusive)
        .lt("created_at", periodBounds.endExclusive);
    }

    query = query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(TRANSACTION_LOG_PAGE_SIZE);

    if (cursor) {
      // Keyset continuation strictly below the last returned (created_at, id)
      // pair. Values are raw PostgreSQL strings (full timestamp precision, no
      // Date rounding) quoted as literals; user input never enters this
      // expression.
      query = query.or(
        `created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt."${cursor.id}")`
      );
    }

    const { data, error } = await query.abortSignal(signal);
    if (error) throw error;

    const page = (data ?? []) as unknown as TransactionLog[];
    if (page.length === 0) break;

    rows.push(...page);
    const last = page[page.length - 1];
    cursor = { created_at: last.created_at, id: last.id };
  }

  return rows;
}

function useTransactionLogIdentity() {
  const { user, profile } = useAuth();
  return {
    enabled: Boolean(user?.id && profile?.organization_id),
    userKey: user?.id ?? null,
    orgKey: profile?.organization_id ?? null,
  };
}

export function useTransactionLogs(filters?: TransactionLogFilters) {
  const { enabled, userKey, orgKey } = useTransactionLogIdentity();
  const activeFilters = filters ?? {};
  return useQuery({
    queryKey: ["transaction_logs", "list", userKey, orgKey, activeFilters],
    queryFn: ({ signal }) => fetchTransactionLogPages(activeFilters, signal),
    enabled,
  });
}

export function useTransactionLogDateBounds(
  filters: Omit<TransactionLogFilters, "period">
) {
  const { enabled, userKey, orgKey } = useTransactionLogIdentity();
  return useQuery<LogDateBounds>({
    queryKey: ["transaction_logs", "date_bounds", userKey, orgKey, filters],
    enabled,
    queryFn: async ({ signal }) => {
      const [earliest, latest] = await Promise.all([
        buildTransactionLogQuery(filters, "dates").query
          .order("created_at", { ascending: true })
          .limit(1)
          .abortSignal(signal),
        buildTransactionLogQuery(filters, "dates").query
          .order("created_at", { ascending: false })
          .limit(1)
          .abortSignal(signal),
      ]);
      if (earliest.error) throw earliest.error;
      if (latest.error) throw latest.error;
      const earliestAt = earliest.data?.[0]?.created_at;
      const latestAt = latest.data?.[0]?.created_at;
      if (!earliestAt || !latestAt) return null;
      return { earliest: earliestAt, latest: latestAt };
    },
  });
}

export interface UpdateTransactionLogInput {
  logId: string;
  itemCode: string;
  projectId: string | null;
  quantity: number;
  transactionType: "checkout" | "restock";
  entryType: "added_item" | "restock" | "checkout" | "return";
  createdAt?: string | null;
  itemCategory?: string | null;
}

export function useUpdateTransactionLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      logId,
      itemCode,
      projectId,
      quantity,
      transactionType,
      entryType,
      createdAt = null,
      itemCategory = null,
    }: UpdateTransactionLogInput) => {
      const { data, error } = await supabase.rpc("update_transaction_log", {
        p_log_id: logId,
        p_item_code: itemCode.trim(),
        p_project_id: projectId,
        p_quantity: quantity,
        p_transaction_type: transactionType,
        p_entry_type: entryType,
        p_created_at: createdAt,
        p_item_category: itemCategory?.trim() || null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      queryClient.invalidateQueries({ queryKey: ["item_return_allocations"] });
      notifications.show({ color: "green", title: "Success", message: "Transaction updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update transaction: ${error.message}` }),
  });
}

export function useCheckoutItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      project_id,
      item_code,
      quantity = 1,
    }: {
      project_id: string;
      item_code: string;
      quantity?: number;
    }) => {
      // Single atomic RPC: locks the stock row (SELECT FOR UPDATE), validates stock,
      // decrements, and writes the transaction_log — all in one Postgres transaction.
      // auth.uid() is captured server-side for user_id.
      const { data, error } = await supabase.rpc("checkout_item", {
        p_item_code: item_code,
        p_quantity: quantity,
        p_project_id: project_id,
      });

      if (error) throw new Error(error.message);
      return data as { success: boolean; new_amount: number; log_id: string };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Checkout failed: ${error.message}` }),
  });
}

export function useCheckoutItemsBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      project_id,
      items,
    }: {
      project_id: string;
      items: BatchCheckoutInputItem[] | ScannedCheckoutItem[];
    }) => {
      const payload = items.map((entry) => ({
        item_code: "item" in entry ? entry.item.item_code : entry.item_code,
        quantity: entry.quantity,
      }));

      const { data, error } = await supabase.rpc("checkout_items_batch", {
        p_project_id: project_id,
        p_items: payload,
      });

      if (error) throw new Error(error.message);
      return data as {
        success: boolean;
        project_id: string;
        total_unique_items: number;
        total_quantity: number;
        results: { item_code: string; quantity: number; new_amount: number; log_id: string }[];
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      queryClient.invalidateQueries({ queryKey: ["item_return_allocations"] });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Checkout failed: ${error.message}` }),
  });
}

export function useReturnItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      project_id,
      item_code,
      quantity = 1,
    }: {
      project_id: string;
      item_code: string;
      quantity?: number;
    }) => {
      const { data, error } = await supabase.rpc("return_item", {
        p_item_code: item_code,
        p_project_id: project_id,
        p_quantity: quantity,
      });

      if (error) throw new Error(error.message);
      return data as {
        success: boolean;
        new_amount: number;
        remaining_allocation: number;
        log_id: string;
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      queryClient.invalidateQueries({ queryKey: ["item_return_allocations"] });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Return failed: ${error.message}` }),
  });
}

export function useItemReturnAllocations(itemCode?: string) {
  return useQuery({
    queryKey: ["item_return_allocations", itemCode],
    enabled: Boolean(itemCode),
    queryFn: async () => {
      if (!itemCode) return [];

      const { data, error } = await supabase
        .from("transaction_logs")
        .select(`
          project_id,
          quantity,
          entry_type,
          transaction_type,
          projects!transaction_logs_project_id_fkey(project_id, project_name, is_active)
        `)
        .eq("item_code", itemCode)
        .not("project_id", "is", null);

      if (error) throw error;

      const allocationMap = new Map<string, ItemProjectAllocation>();

      (data || []).forEach((row) => {
        const project = Array.isArray(row.projects) ? row.projects[0] : row.projects;
        if (!project || !row.project_id) return;

        const existing = allocationMap.get(row.project_id) || {
          project_id: row.project_id,
          project_name: project.project_name,
          is_active: project.is_active !== false,
          allocated_quantity: 0,
        };

        if (row.entry_type === "checkout" || (!row.entry_type && row.transaction_type === "checkout")) {
          existing.allocated_quantity += row.quantity;
        } else if (row.entry_type === "return") {
          existing.allocated_quantity -= row.quantity;
        }

        allocationMap.set(row.project_id, existing);
      });

      return Array.from(allocationMap.values())
        .filter((entry) => entry.allocated_quantity > 0)
        .sort((a, b) => a.project_name.localeCompare(b.project_name));
    },
  });
}

// Settings
export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("settings")
        .select("*");
      if (error) throw error;
      return data as Settings[];
    },
  });
}

export function useABCThresholds() {
  return useQuery({
    queryKey: ["settings", "abc_thresholds"],
    queryFn: async () => {
      const organizationId = await getCurrentOrganizationId();
      const { data, error } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "abc_thresholds")
        .eq("organization_id", organizationId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      // If no data exists, return default thresholds
      if (!data || !data.value) {
        // Try to insert default values
        try {
          await supabase.from("settings").insert({
            key: "abc_thresholds",
            value: { A: 30, B: 20, C: 10 },
            organization_id: organizationId,
          });
        } catch (e) {
          // Ignore insert error (might already exist)
        }
        return { A: 30, B: 20, C: 10 };
      }

      return data.value as unknown as ABCThresholds;
    },
  });
}

export function useUpdateABCThresholds() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (thresholds: ABCThresholds) => {
      const organizationId = await getCurrentOrganizationId();
      const { error, count } = await supabase
        .from("settings")
        .update(
          { value: { A: thresholds.A, B: thresholds.B, C: thresholds.C } },
          { count: "exact" }
        )
        .eq("key", "abc_thresholds")
        .eq("organization_id", organizationId);
      if (error) throw error;

      if (!count) {
        const { error: insertError } = await supabase.from("settings").insert({
          key: "abc_thresholds",
          value: { A: thresholds.A, B: thresholds.B, C: thresholds.C },
          organization_id: organizationId,
        });
        if (insertError) throw insertError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notifications.show({ color: "green", title: "Success", message: "ABC thresholds updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update thresholds: ${error.message}` }),
  });
}

// Categories - Now from categories table
export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Category[];
    },
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase
        .from("categories")
        .insert({ name: name.trim() })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      notifications.show({ color: "green", title: "Success", message: "Category created successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to create category: ${error.message}` }),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error } = await supabase
        .from("categories")
        .update({ name: name.trim() })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      notifications.show({ color: "green", title: "Success", message: "Category updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update category: ${error.message}` }),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      notifications.show({ color: "green", title: "Success", message: "Category deleted successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to delete category: ${error.message}` }),
  });
}

// Vendors
export function useVendors() {
  return useQuery({
    queryKey: ["vendors"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Vendor[];
    },
  });
}

export function useCreateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, contact_info }: { name: string; contact_info?: string | null }) => {
      const organizationId = await getCurrentOrganizationId();
      const { data, error } = await supabase
        .from("vendors")
        .insert({
          name: name.trim(),
          contact_info: contact_info?.trim() || null,
          organization_id: organizationId,
        })
        .select()
        .single();
      if (error) throw error;
      return data as Vendor;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      notifications.show({ color: "green", title: "Success", message: "Vendor created successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to create vendor: ${error.message}` }),
  });
}

export function useUpdateVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      name,
      contact_info,
    }: {
      id: string;
      name: string;
      contact_info?: string | null;
    }) => {
      const { data, error } = await supabase
        .from("vendors")
        .update({
          name: name.trim(),
          contact_info: contact_info?.trim() || null,
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as Vendor;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      queryClient.invalidateQueries({ queryKey: ["items"] });
      notifications.show({ color: "green", title: "Success", message: "Vendor updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update vendor: ${error.message}` }),
  });
}

export function useDeleteVendor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("vendors").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      queryClient.invalidateQueries({ queryKey: ["items"] });
      notifications.show({ color: "green", title: "Success", message: "Vendor deleted successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to delete vendor: ${error.message}` }),
  });
}

export function useLookupItemByCode() {
  return useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await supabase
        .from("items")
        .select("*, vendors(id, name, contact_info)")
        .ilike("item_code", code)
        .single();
      if (error) throw error;
      return data as Item;
    },
  });
}

// Project Label (customizable: "Projects" or "Departments")
export function useProjectLabel() {
  return useQuery({
    queryKey: ["settings", "project_label"],
    queryFn: async () => {
      const organizationId = await getCurrentOrganizationId();
      const { data, error } = await supabase
        .from("settings")
        .select("*")
        .eq("key", "project_label")
        .eq("organization_id", organizationId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        try {
          await supabase.from("settings").insert({
            key: "project_label",
            value: "Projects",
            organization_id: organizationId,
          });
        } catch (e) {
          // Ignore insert error (might already exist)
        }
        return "Projects";
      }
      return data.value as string;
    },
  });
}

export function useUpdateProjectLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (label: string) => {
      const organizationId = await getCurrentOrganizationId();
      const { error, count } = await supabase
        .from("settings")
        .update({ value: label }, { count: "exact" })
        .eq("key", "project_label")
        .eq("organization_id", organizationId);
      if (error) throw error;

      if (!count) {
        const { error: insertError } = await supabase.from("settings").insert({
          key: "project_label",
          value: label,
          organization_id: organizationId,
        });
        if (insertError) throw insertError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      notifications.show({ color: "green", title: "Success", message: "Project label updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update label: ${error.message}` }),
  });
}
// Low Stock Alerts
export function useLowStockAlerts() {
 return useQuery({
 queryKey: ["inventory_alerts"],
 queryFn: async () => {
 const { data, error } = await supabase
 .from("inventory_alerts")
 .select("*")
 .eq("is_dismissed", false)
 .order("created_at", { ascending: false });
 if (error) throw error;
 return data as InventoryAlert[];
 },
 });
}

export function useDismissAlert() {
 const queryClient = useQueryClient();
 return useMutation({
 mutationFn: async (alertId: string) => {
 const { error } = await supabase
 .from("inventory_alerts")
 .update({ is_dismissed: true, dismissed_at: new Date().toISOString() })
 .eq("id", alertId);
 if (error) throw error;
 },
 onSuccess: () => {
 queryClient.invalidateQueries({ queryKey: ["inventory_alerts"] });
 notifications.show({ color: "green", title: "Success", message: "Alert dismissed" });
 },
 onError: (error) => {
 notifications.show({ color: "red", title: "Error", message: `Failed to dismiss alert: ${error.message}` });
 },
 });
}

// Serial Numbers
export function useSerialNumbers() {
  return useQuery({
    queryKey: ["serial_numbers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("serial_numbers")
        .select("*, items(description)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as (SerialNumber & { items?: { description: string } })[];
    },
  });
}
export function useCreateSerial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (serial: Omit<SerialNumber, "id" | "created_at" | "updated_at">) => {
      const { error } = await supabase.from("serial_numbers").insert(serial);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["serial_numbers"] });
      notifications.show({ color: "green", title: "Success", message: "Serial number added" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to add serial: ${error.message}` }),
  });
}
// Batch Lots
export function useBatchLots() {
  return useQuery({
    queryKey: ["batch_lots"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("batch_lots")
        .select("*, items(description)")
        .order("expiry_date", { ascending: true });
      if (error) throw error;
      return data as (BatchLot & { items?: { description: string } })[];
    },
  });
}
export function useCreateBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (batch: Omit<BatchLot, "id" | "created_at" | "updated_at">) => {
      const { error } = await supabase.from("batch_lots").insert(batch);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["batch_lots"] });
      notifications.show({ color: "green", title: "Success", message: "Batch lot added" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to add batch: ${error.message}` }),
  });
}
// Purchase Orders
export function usePurchaseOrders() {
  return useQuery({
    queryKey: ["purchase_orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, vendors(name), po_line_items(*)")
        .order("order_date", { ascending: false });
      if (error) throw error;
      return data as (PurchaseOrder & { vendors?: { name: string }; po_line_items?: POLineItem[] })[];
    },
  });
}
export function useCreatePO() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (po: { po_number: string; vendor_id: string | null; line_items: Omit<POLineItem, "id" | "purchase_order_id">[] }) => {
      const { data: poData, error: poError } = await supabase
        .from("purchase_orders")
        .insert({ po_number: po.po_number, vendor_id: po.vendor_id, status: "draft" })
        .select()
        .single();
      if (poError) throw poError;
      const lines = po.line_items.map(l => ({ ...l, purchase_order_id: poData.id }));
      const { error: lineError } = await supabase.from("po_line_items").insert(lines);
      if (lineError) throw lineError;
      return poData;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase_orders"] });
      notifications.show({ color: "green", title: "Success", message: "Purchase order created" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to create PO: ${error.message}` }),
  });
}
export function useReceivePO() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ poId, lineItems }: { poId: string; lineItems: { id: string; received_quantity: number }[] }) => {
      for (const item of lineItems) {
        await supabase.from("po_line_items").update({ received_quantity: item.received_quantity }).eq("id", item.id);
      }
      const { error } = await supabase.from("purchase_orders").update({ status: "received" }).eq("id", poId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase_orders"] });
      queryClient.invalidateQueries({ queryKey: ["items"] });
      notifications.show({ color: "green", title: "Success", message: "PO received and inventory updated" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to receive PO: ${error.message}` }),
  });
}

// Locations
export function useLocations() {
  return useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Location[];
    },
  });
}
export function useCreateLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (loc: Omit<Location, "id" | "created_at" | "updated_at">) => {
      const orgId = await getCurrentOrganizationId();
      const { error } = await supabase.from("locations").insert({ ...loc, organization_id: orgId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      notifications.show({ color: "green", title: "Success", message: "Location added" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to add location: ${error.message}` }),
  });
}
export function useUpdateLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      name,
      address,
      is_active,
    }: {
      id: string;
      name: string;
      address?: string | null;
      is_active: boolean;
    }) => {
      const { data, error } = await supabase
        .from("locations")
        .update({
          name: name.trim(),
          address: address?.trim() || null,
          is_active,
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as Location;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      notifications.show({ color: "green", title: "Success", message: "Location updated successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to update location: ${error.message}` }),
  });
}
export function useDeleteLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("locations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      notifications.show({ color: "green", title: "Success", message: "Location deleted successfully" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to delete location: ${error.message}` }),
  });
}
// Item Bundles
export interface ItemBundleWithItems extends ItemBundle {
  bundle_item: { description: string } | null;
  component_item: { description: string } | null;
}
export function useItemBundles() {
  return useQuery({
    queryKey: ["item_bundles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("item_bundles")
        .select("*, bundle_item:items!bundle_item_code(description), component_item:items!component_item_code(description)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as ItemBundleWithItems[]; // Supabase join shape not inferable
    },
  });
}
export function useCreateBundle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bundle: Omit<ItemBundle, "id" | "created_at">) => {
      const orgId = await getCurrentOrganizationId();
      const { error } = await supabase.from("item_bundles").insert({ ...bundle, organization_id: orgId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["item_bundles"] });
      notifications.show({ color: "green", title: "Success", message: "Bundle created" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to create bundle: ${error.message}` }),
  });
}
// Scheduled Reports
export function useScheduledReports() {
  return useQuery({
    queryKey: ["scheduled_reports"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("scheduled_reports")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ScheduledReport[];
    },
  });
}
export function useCreateScheduledReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (report: Omit<ScheduledReport, "id" | "organization_id" | "user_id" | "created_at" | "updated_at" | "last_run_at">) => {
      const orgId = await getCurrentOrganizationId();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase.from("scheduled_reports").insert({ ...report, organization_id: orgId, user_id: user.id });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["scheduled_reports"] });
      notifications.show({ color: "green", title: "Success", message: "Report scheduled" });
    },
    onError: (error) => notifications.show({ color: "red", title: "Error", message: `Failed to schedule report: ${error.message}` }),
  });
}
