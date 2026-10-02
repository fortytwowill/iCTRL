import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import type { Database } from "@/integrations/supabase/types";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Organization = Database["public"]["Tables"]["organizations"]["Row"];
type Subscription = Database["public"]["Tables"]["subscriptions"]["Row"];

interface AccountData extends Profile {
  organization?: Organization | null;
  subscription?: Subscription | null;
  email?: string;
}

export default function AdminAccounts() {
  const { isAdmin } = useAuth();
  const [accounts, setAccounts] = useState<AccountData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    fetchAccounts();
  }, [isAdmin]);

  async function fetchAccounts() {
    try {
      setLoading(true);
      // Fetch profiles with org and sub data
      const { data: profiles, error } = await supabase
        .from("profiles")
        .select(`
          *,
          organizations ( * ),
          subscriptions ( * )
        `)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Enrich with email from auth (requires service role or edge function in real prod, 
      // but for this UI we'll rely on what's available or mock for now if needed. 
      // In a real scenario, we'd use an Edge Function to get emails securely).
      // For now, we'll just show what we have.
      
      setAccounts(profiles || []);
    } catch (err) {
      console.error(err);
      toast.error("Failed to load accounts");
    } finally {
      setLoading(false);
    }
  }

  async function handleExtendTrial(orgId: string) {
    try {
      const { data, error } = await supabase.rpc("admin_extend_trial", {
        p_organization_id: orgId,
        p_days: 7,
      });
      if (error) throw error;
      toast.success("Trial extended by 7 days");
      fetchAccounts();
    } catch (err) {
      toast.error("Failed to extend trial");
    }
  }

  async function handleFreeAccount(orgId: string) {
    try {
      const { data, error } = await supabase.rpc("admin_free_account", {
        p_organization_id: orgId,
      });
      if (error) throw error;
      toast.success("Account moved to free tier");
      fetchAccounts();
    } catch (err) {
      toast.error("Failed to update account");
    }
  }

  const filteredAccounts = accounts.filter(acc => 
    acc.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    acc.id.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-gray-500" />
        <Input
          placeholder="Search by name or ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Organization</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Trial Ends</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredAccounts.map((acc) => (
            <TableRow key={acc.id}>
              <TableCell>{acc.full_name || "—"}</TableCell>
              <TableCell>{acc.organization?.name || "—"}</TableCell>
              <TableCell>
                <Badge variant={acc.subscription?.status === "active" ? "default" : "secondary"}>
                  {acc.organization?.subscription_status || "none"}
                </Badge>
              </TableCell>
              <TableCell>
                {acc.organization?.trial_ends_at 
                  ? new Date(acc.organization.trial_ends_at).toLocaleDateString() 
                  : "—"}
              </TableCell>
              <TableCell className="space-x-2">
                {acc.organization && (
                  <>
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => handleExtendTrial(acc.organization.id)}
                    >
                      +7d Trial
                    </Button>
                    <Button 
                      size="sm" 
                      variant="destructive" 
                      onClick={() => handleFreeAccount(acc.organization.id)}
                    >
                      Free
                    </Button>
                  </>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}