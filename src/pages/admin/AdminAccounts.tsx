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
 const { isPlatformAdmin } = useAuth();
  const [accounts, setAccounts] = useState<AccountData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
 if (!isPlatformAdmin) return;
    fetchAccounts();
 }, [isPlatformAdmin]);

  async function fetchAccounts() {
 try {
 setLoading(true);
 const { data, error } = await supabase.rpc("admin_list_accounts");
 if (error) throw error;
 setAccounts(data || []);
 } catch (err) {
 console.error(err);
 toast.error("Failed to load accounts");
 } finally {
 setLoading(false);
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
 <div className="space-y-6">
 <div className="flex items-center gap-4 bg-card p-4 rounded-lg border shadow-sm">
 <Search className="h-5 w-5 text-muted-foreground" />
 <Input
 placeholder="Search by name or ID..."
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 className="max-w-md"
 />
 </div>
 <div className="bg-card rounded-lg border shadow-sm overflow-hidden">
 <Table>
 <TableHeader className="bg-muted/50">
 <TableRow>
 <TableHead className="font-semibold text-foreground">Name</TableHead>
 <TableHead className="font-semibold text-foreground">Organization</TableHead>
 <TableHead className="font-semibold text-foreground">Status</TableHead>
 <TableHead className="font-semibold text-foreground">Trial Ends</TableHead>
 <TableHead className="font-semibold text-foreground">Actions</TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {filteredAccounts.map((acc) => (
 <TableRow key={acc.id} className="hover:bg-muted/50">
 <TableCell className="font-medium">{acc.full_name || "—"}</TableCell>
 <TableCell>{acc.organization?.name || "—"}</TableCell>
 <TableCell>
 <Badge variant={acc.organization?.subscription_status === "active" ? "default" : "secondary"} className={acc.organization?.subscription_status === "trialing" ? "bg-yellow-100 text-yellow-800 hover:bg-yellow-100 dark:bg-yellow-900 dark:text-yellow-200" : ""}>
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
 </div>
    </div>
  );
}