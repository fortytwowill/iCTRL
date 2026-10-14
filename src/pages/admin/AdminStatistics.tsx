import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function AdminStatistics() {
 const [stats, setStats] = useState<{
 totalOrgs: number;
 activeTrials: number;
 totalUsers: number;
 totalItems: number;
 totalPurchaseOrders: number;
 totalLocations: number;
 activeAlerts: number;
 totalBundles: number;
 } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
  }, []);

  async function fetchStats() {
    try {
      const { data, error } = await supabase.rpc("admin_get_statistics");
      if (error) throw error;
      // admin_get_statistics returns jsonb_build_object with snake_case keys
      // (20261004000014_separate_platform_admin_authority.sql; total_items added
      // by migration015).
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Malformed statistics payload");
      }
 if (
 typeof data.total_organizations !== "number" ||
 typeof data.total_users !== "number" ||
 typeof data.active_trials !== "number" ||
 typeof data.total_items !== "number" ||
 typeof data.total_purchase_orders !== "number" ||
 typeof data.total_locations !== "number" ||
 typeof data.active_alerts !== "number" ||
 typeof data.total_bundles !== "number"
 ) {
 throw new Error("Malformed statistics payload");
 }
 setStats({
 totalOrgs: data.total_organizations,
 totalUsers: data.total_users,
 activeTrials: data.active_trials,
 totalItems: data.total_items,
 totalPurchaseOrders: data.total_purchase_orders,
 totalLocations: data.total_locations,
 activeAlerts: data.active_alerts,
 totalBundles: data.total_bundles,
 });
    } catch (err) {
      toast.error("Failed to load statistics");
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  if (!stats) {
    return (
      <div className="glass-card rounded-xl border border-border/50 py-12 text-center text-muted-foreground">
        Failed to load statistics
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <div className="glass-card rounded-xl border border-border/50 p-6">
        <div className="text-sm font-medium text-muted-foreground">Total Organizations</div>
        <div className="mt-2 text-3xl font-bold">{stats.totalOrgs}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Active Trials</div>
 <div className="mt-2 text-3xl font-bold text-primary">{stats.activeTrials}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Total Users</div>
 <div className="mt-2 text-3xl font-bold text-primary">{stats.totalUsers}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Total Items</div>
 <div className="mt-2 text-3xl font-bold">{stats.totalItems}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Active Trials</div>
 <div className="mt-2 text-3xl font-bold text-primary">{stats.activeTrials}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Total Users</div>
 <div className="mt-2 text-3xl font-bold text-primary">{stats.totalUsers}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Total Items</div>
 <div className="mt-2 text-3xl font-bold">{stats.totalItems}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Purchase Orders</div>
 <div className="mt-2 text-3xl font-bold text-primary">{stats.totalPurchaseOrders}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Locations</div>
 <div className="mt-2 text-3xl font-bold">{stats.totalLocations}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Active Alerts</div>
 <div className="mt-2 text-3xl font-bold text-warning">{stats.activeAlerts}</div>
 </div>
 <div className="glass-card rounded-xl border border-border/50 p-6">
 <div className="text-sm font-medium text-muted-foreground">Item Bundles</div>
 <div className="mt-2 text-3xl font-bold">{stats.totalBundles}</div>
 </div>
    </div>
  );
}