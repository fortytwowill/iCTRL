import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader, Text, SimpleGrid, Paper } from "@mantine/core";
import { notifications } from "@mantine/notifications";

export default function AdminStatistics() {
  const [stats, setStats] = useState<{
    totalOrgs: number;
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
        totalItems: data.total_items,
        totalPurchaseOrders: data.total_purchase_orders,
        totalLocations: data.total_locations,
        activeAlerts: data.active_alerts,
        totalBundles: data.total_bundles,
      });
    } catch (err) {
      notifications.show({ title: "Error", message: "Failed to load statistics", color: "red" });
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><Loader size="lg" /></div>;

  if (!stats) {
    return (
      <Paper className="glass-card" withBorder p="xl" ta="center">
        <Text c="dimmed">Failed to load statistics</Text>
      </Paper>
    );
  }

  const cards = [
    { label: "Total Organizations", value: stats.totalOrgs },
    { label: "Total Users", value: stats.totalUsers, primary: true },
    { label: "Total Items", value: stats.totalItems },
    { label: "Purchase Orders", value: stats.totalPurchaseOrders, primary: true },
    { label: "Locations", value: stats.totalLocations },
    { label: "Active Alerts", value: stats.activeAlerts, warning: true },
    { label: "Item Bundles", value: stats.totalBundles },
  ];

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
      {cards.map((card) => (
        <Paper key={card.label} className="glass-card" withBorder p="lg" radius="md">
          <Text size="sm" fw={500} c="dimmed">{card.label}</Text>
          <Text
            size="2rem"
            fw={700}
            mt="xs"
            c={card.warning ? "orange" : card.primary ? "blue" : undefined}
          >
            {card.value}
          </Text>
        </Paper>
      ))}
    </SimpleGrid>
  );
}