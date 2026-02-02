import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Item, Personnel, Project, TransactionLog } from "@/types/inventory";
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
      const { data, error } = await supabase.from("items").insert(item).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] });
      toast.success("Item created successfully");
    },
    onError: (error) => toast.error(`Failed to create item: ${error.message}`),
  });
}

export function useUpdateItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item_code, ...updates }: Partial<Item> & { item_code: string }) => {
      const { data, error } = await supabase
        .from("items")
        .update(updates)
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

// Transaction Logs
export function useTransactionLogs() {
  return useQuery({
    queryKey: ["transaction_logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transaction_logs")
        .select(`
          *,
          personnel(*),
          projects(*),
          items(*)
        `)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as TransactionLog[];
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

      // Create transaction log
      const { data, error: logError } = await supabase
        .from("transaction_logs")
        .insert({
          person_id,
          project_id,
          item_code,
          quantity,
          transaction_type: "checkout",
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

// Lookup functions for scanner
export function useLookupPersonByBarcode() {
  return useMutation({
    mutationFn: async (barcode: string) => {
      const { data, error } = await supabase
        .from("personnel")
        .select("*")
        .eq("person_barcode", barcode)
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
        .eq("project_barcode", barcode)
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
        .eq("item_code", code)
        .single();
      if (error) throw error;
      return data as Item;
    },
  });
}
