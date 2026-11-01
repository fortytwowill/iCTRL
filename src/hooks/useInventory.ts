import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import {
 getLogPeriodBounds,
 type LogDateBounds,
 type LogPeriod,
} from "@/lib/logPeriod";
import { useAuth } from "@/contexts/AuthContext";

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
 if (!res.ok) throw new Error("Failed to fetch items");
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
 const res = await fetch("/api/inventory", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ ...item, organizationId: currentOrg.id }),
 });
 if (!res.ok) throw new Error("Failed to create item");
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
 const res = await fetch(`/api/inventory/${item_code}`, {
 method: "PATCH",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(updates),
 });
 if (!res.ok) throw new Error("Failed to update item");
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
 const res = await fetch(`/api/inventory/${item_code}`, { method: "DELETE" });
 if (!res.ok) throw new Error("Failed to delete item");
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
 if (!res.ok) throw new Error("Failed to fetch projects");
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
 if (!res.ok) throw new Error("Failed to create project");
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
 if (!res.ok) throw new Error("Failed to update project");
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
 if (!res.ok) throw new Error("Failed to delete project");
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
export interface TransactionLogFilters {
 period?: LogPeriod;
 customStartDate?: string;
 customEndDate?: string;
 entry_type?: string;
 item_code?: string;
 user_id?: string;
 project_id?: string;
}

export function useTransactionLogs(filters?: TransactionLogFilters) {
 const { currentOrg } = useAuth();
 return useQuery({
 queryKey: ["transactionLogs", currentOrg?.id, filters],
 queryFn: async () => {
 if (!currentOrg) return [];
 const params = new URLSearchParams({ orgId: currentOrg.id });
 if (filters?.period) params.set("period", filters.period);
 if (filters?.customStartDate) params.set("startDate", filters.customStartDate);
 if (filters?.customEndDate) params.set("endDate", filters.customEndDate);
 if (filters?.entry_type) params.set("entryType", filters.entry_type);
 if (filters?.item_code) params.set("itemCode", filters.item_code);
 
 const res = await fetch(`/api/inventory/logs?${params}`);
 if (!res.ok) throw new Error("Failed to fetch logs");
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
 if (!res.ok) throw new Error("Failed to fetch settings");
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
 const res = await fetch(`/api/inventory/categories?orgId=${currentOrg.id}`);
 if (!res.ok) throw new Error("Failed to fetch categories");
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
 if (!res.ok) throw new Error("Failed to fetch vendors");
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
 if (!res.ok) throw new Error("Failed to fetch locations");
 return res.json();
 },
 enabled: !!currentOrg,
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
 if (!res.ok) throw new Error("Failed to fetch serials");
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
 if (!res.ok) throw new Error("Failed to fetch batches");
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
 if (!res.ok) throw new Error("Failed to fetch POs");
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
 if (!res.ok) throw new Error("Failed to fetch reports");
 return res.json();
 },
 enabled: !!currentOrg,
 });
}