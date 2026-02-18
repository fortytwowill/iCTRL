import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Item, Personnel, Project, TransactionLog, Settings, ABCThresholds, Category } from "@/types/inventory";
import { toast } from "sonner";

// Items
export function useItems() {
  return useQuery({
    queryKey: ["items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("*")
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
      // Trim text fields
      const trimmedItem = {
        ...item,
        item_code: item.item_code.trim(),
        external_item_code: item.external_item_code?.trim() || null,
        description: item.description.trim(),
        // Set amount = initial_quantity for new items
        amount: item.initial_quantity,
      };
      
      const { data, error } = await supabase.from("items").insert(trimmedItem).select().single();
      if (error) throw error;
      
      // Get system personnel for logging (no project needed for warehouse movements)
      const systemPersonnel = await getSystemPersonnel();
      
      if (systemPersonnel) {
        await supabase.from("transaction_logs").insert({
          person_id: systemPersonnel.person_id,
          project_id: null, // No project for warehouse movements
          item_code: trimmedItem.item_code,
          quantity: trimmedItem.initial_quantity,
          transaction_type: "restock",
          entry_type: "added_item",
        });
      }
      
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      toast.success("Item created successfully");
    },
    onError: (error) => toast.error(`Failed to create item: ${error.message}`),
  });
}

// Helper function to get system personnel - creates if not exists
async function getSystemPersonnel(): Promise<Personnel | null> {
  // First try to find existing system personnel
  const { data: existing } = await supabase
    .from("personnel")
    .select("*")
    .eq("person_barcode", "SYSTEM")
    .maybeSingle();
  
  if (existing) return existing as Personnel;
  
  // If not found, create the system personnel
  const { data: newPersonnel, error } = await supabase
    .from("personnel")
    .insert({ name: "System", person_barcode: "SYSTEM" })
    .select()
    .single();
  
  if (error) {
    console.error("Failed to create system personnel:", error);
    return null;
  }
  
  return newPersonnel as Personnel;
}

export function useUpdateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item_code, ...updates }: Partial<Item> & { item_code: string }) => {
      // Trim text fields if present
      const trimmedUpdates = {
        ...updates,
        ...(updates.external_item_code !== undefined && { 
          external_item_code: updates.external_item_code?.trim() || null 
        }),
        ...(updates.description && { description: updates.description.trim() }),
      };
      
      const { data, error } = await supabase
        .from("items")
        .update(trimmedUpdates)
        .eq("item_code", item_code)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      toast.success("Item updated successfully");
    },
    onError: (error) => toast.error(`Failed to update item: ${error.message}`),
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
      toast.success("Item deleted successfully");
    },
    onError: (error) => toast.error(`Failed to delete item: ${error.message}`),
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

      // Get system personnel for logging (no project needed for warehouse movements)
      const systemPersonnel = await getSystemPersonnel();
      
      if (systemPersonnel) {
        const { error: logError } = await supabase
          .from("transaction_logs")
          .insert({
            person_id: systemPersonnel.person_id,
            project_id: null, // No project for warehouse movements
            item_code,
            quantity,
            transaction_type: "restock",
            entry_type: "restock",
          });
        
        if (logError) throw logError;
      }

      return { newAmount, newRestockLevel };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
      toast.success(`Stock updated to ${data.newAmount} units`);
    },
    onError: (error) => toast.error(`Restock failed: ${error.message}`),
  });
}

// Personnel
export function usePersonnel() {
  return useQuery({
    queryKey: ["personnel"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("personnel")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Personnel[];
    },
  });
}

export function useCreatePersonnel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (person: Omit<Personnel, "person_id" | "created_at" | "updated_at">) => {
      const { data, error } = await supabase.from("personnel").insert(person).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      toast.success("Personnel created successfully");
    },
    onError: (error) => toast.error(`Failed to create personnel: ${error.message}`),
  });
}

export function useUpdatePersonnel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ person_id, ...updates }: Partial<Personnel> & { person_id: string }) => {
      const { data, error } = await supabase
        .from("personnel")
        .update(updates)
        .eq("person_id", person_id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      toast.success("Personnel updated successfully");
    },
    onError: (error) => toast.error(`Failed to update personnel: ${error.message}`),
  });
}

export function useDeletePersonnel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (person_id: string) => {
      const { error } = await supabase.from("personnel").delete().eq("person_id", person_id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      toast.success("Personnel deleted successfully");
    },
    onError: (error) => toast.error(`Failed to delete personnel: ${error.message}`),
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
      const { data, error } = await supabase.from("projects").insert(project).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project created successfully");
    },
    onError: (error) => toast.error(`Failed to create project: ${error.message}`),
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ project_id, ...updates }: Partial<Project> & { project_id: string }) => {
      const { data, error } = await supabase
        .from("projects")
        .update(updates)
        .eq("project_id", project_id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project updated successfully");
    },
    onError: (error) => toast.error(`Failed to update project: ${error.message}`),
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
      toast.success("Project deleted successfully");
    },
    onError: (error) => toast.error(`Failed to delete project: ${error.message}`),
  });
}

// Transaction Logs with filters - Fixed: "all" values are treated as no filter
export function useTransactionLogs(filters?: {
  type?: 'checkout' | 'restock';
  entryType?: string;
  category?: string;
  projectId?: string;
  month?: number;
  year?: number;
}) {
  return useQuery({
    queryKey: ["transaction_logs", filters],
    queryFn: async () => {
      let query = supabase
        .from("transaction_logs")
        .select(`
          *,
          personnel(*),
          projects(*),
          items(*)
        `)
        .order("created_at", { ascending: false });
      
      if (filters?.type) {
        query = query.eq("transaction_type", filters.type);
      }
      
      // Filter by entry_type if set and not "all"
      if (filters?.entryType && filters.entryType !== "all") {
        query = query.eq("entry_type", filters.entryType as "added_item" | "restock" | "checkout");
      }
      
      // Only filter by projectId if it's set and not empty
      if (filters?.projectId && filters.projectId !== "" && filters.projectId !== "all") {
        query = query.eq("project_id", filters.projectId);
      }
      
      if (filters?.year) {
        const startDate = new Date(filters.year, filters.month ? filters.month - 1 : 0, 1);
        const endDate = filters.month
          ? new Date(filters.year, filters.month, 0, 23, 59, 59)
          : new Date(filters.year, 11, 31, 23, 59, 59);
        
        query = query
          .gte("created_at", startDate.toISOString())
          .lte("created_at", endDate.toISOString());
      }
      
      const { data, error } = await query.limit(500);
      if (error) throw error;
      
      // Filter by category client-side (since it's on the joined items table)
      // Only filter if category is set and not empty or "all"
      let result = data as TransactionLog[];
      if (filters?.category && filters.category !== "" && filters.category !== "all") {
        result = result.filter(log => log.items?.category === filters.category);
      }
      
      return result;
    },
  });
}

export function useCheckoutItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      person_id,
      project_id,
      item_code,
      quantity = 1,
    }: {
      person_id: string;
      project_id: string;
      item_code: string;
      quantity?: number;
    }) => {
      // First check current stock
      const { data: item, error: itemError } = await supabase
        .from("items")
        .select("amount")
        .eq("item_code", item_code)
        .single();
      
      if (itemError) throw itemError;
      if (item.amount < quantity) {
        throw new Error(`Insufficient stock. Available: ${item.amount}`);
      }

      // Decrement stock
      const { error: updateError } = await supabase
        .from("items")
        .update({ amount: item.amount - quantity })
        .eq("item_code", item_code);
      
      if (updateError) throw updateError;

      // Create transaction log with entry_type = "checkout"
      const { data, error: logError } = await supabase
        .from("transaction_logs")
        .insert({
          person_id,
          project_id,
          item_code,
          quantity,
          transaction_type: "checkout",
          entry_type: "checkout",
        })
        .select()
        .single();
      
      if (logError) throw logError;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["transaction_logs"] });
    },
    onError: (error) => toast.error(`Checkout failed: ${error.message}`),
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
      const { data, error } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "abc_thresholds")
        .maybeSingle();
      
      if (error) throw error;
      
      // If no data exists, return default thresholds
      if (!data || !data.value) {
        // Try to insert default values
        try {
          await supabase.from("settings").insert({
            key: "abc_thresholds",
            value: { A: 30, B: 20, C: 10 }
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
      const { data, error } = await supabase
        .from("settings")
        .update({ value: { A: thresholds.A, B: thresholds.B, C: thresholds.C } })
        .eq("key", "abc_thresholds")
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.success("ABC thresholds updated successfully");
    },
    onError: (error) => toast.error(`Failed to update thresholds: ${error.message}`),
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
      toast.success("Category created successfully");
    },
    onError: (error) => toast.error(`Failed to create category: ${error.message}`),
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
      toast.success("Category updated successfully");
    },
    onError: (error) => toast.error(`Failed to update category: ${error.message}`),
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
      toast.success("Category deleted successfully");
    },
    onError: (error) => toast.error(`Failed to delete category: ${error.message}`),
  });
}

// Lookup functions for scanner
export function useLookupPersonByBarcode() {
  return useMutation({
    mutationFn: async (barcode: string) => {
      const { data, error } = await supabase
        .from("personnel")
        .select("*")
        .ilike("person_barcode", barcode)
        .single();
      if (error) throw error;
      return data as Personnel;
    },
  });
}

export function useLookupProjectByBarcode() {
  return useMutation({
    mutationFn: async (barcode: string) => {
      const { data, error } = await supabase
        .from("projects")
        .select("*")
        .ilike("project_barcode", barcode)
        .single();
      if (error) throw error;
      return data as Project;
    },
  });
}

export function useLookupItemByCode() {
  return useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await supabase
        .from("items")
        .select("*")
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
      const { data, error } = await supabase
        .from("settings")
        .select("*")
        .eq("key", "project_label")
        .maybeSingle();
      if (error) throw error;
      if (!data) return "Projects";
      return data.value as string;
    },
  });
}

export function useUpdateProjectLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (label: string) => {
      const { data, error } = await supabase
        .from("settings")
        .update({ value: label })
        .eq("key", "project_label")
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Project label updated successfully");
    },
    onError: (error) => toast.error(`Failed to update label: ${error.message}`),
  });
}
