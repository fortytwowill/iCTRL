import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function AdminStatistics() {
  const [stats, setStats] = useState<{
    totalOrgs: number;
    activeTrials: number;
    totalUsers: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
  }, []);

 async function fetchStats() {
   try {
     const { data, error } = await supabase.rpc("admin_get_statistics");
     if (error) throw error;
     setStats(data);
   } catch (err) {
     toast.error("Failed to load statistics");
   } finally {
     setLoading(false);
   }
 }

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
       <CardTitle className="text-sm font-medium text-muted-foreground">Total Organizations</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold">{stats?.totalOrgs}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
       <CardTitle className="text-sm font-medium text-muted-foreground">Active Trials</CardTitle>
        </CardHeader>
        <CardContent>
         <div className="text-3xl font-bold text-chart-2">{stats?.activeTrials}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
       <CardTitle className="text-sm font-medium text-muted-foreground">Total Users</CardTitle>
        </CardHeader>
        <CardContent>
         <div className="text-3xl font-bold text-primary">{stats?.totalUsers}</div>
        </CardContent>
      </Card>
    </div>
  );
}