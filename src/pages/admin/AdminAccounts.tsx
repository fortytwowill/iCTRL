import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Loader2, Search, Trash2, CalendarIcon } from "lucide-react";
import type { Database } from "@/integrations/supabase/types";
import { ConfirmDeleteDialog } from "@/components/admin/ConfirmDeleteDialog";
import { ExtendTrialDialog } from "@/components/admin/ExtendTrialDialog";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Organization = Database["public"]["Tables"]["organizations"]["Row"];
type Subscription = Database["public"]["Tables"]["subscriptions"]["Row"];

interface AccountData extends Profile {
  organization?: Organization | null;
  subscription?: Subscription | null;
  email?: string;
}

export default function AdminAccounts() {
  const { user, isPlatformAdmin } = useAuth();
  const [accounts, setAccounts] = useState<AccountData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [singleDeleteTarget, setSingleDeleteTarget] = useState<string | null>(null);
  const [extendTrialTarget, setExtendTrialTarget] = useState<{ orgId: string; orgName: string; trialEndsAt?: string | null } | null>(null);
  const [extendingTrial, setExtendingTrial] = useState(false);

  useEffect(() => {
    if (isPlatformAdmin) fetchAccounts();
  }, [isPlatformAdmin]);

  async function fetchAccounts() {
    try {
      const { data, error } = await supabase.rpc("admin_list_accounts");
      if (error) throw error;
      setAccounts(data ?? []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load accounts";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleFreeAccount(orgId: string) {
    try {
      const { error } = await supabase.rpc("admin_free_account", { p_organization_id: orgId });
      if (error) throw error;
      toast.success("Account freed");
      await fetchAccounts();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to free account";
      toast.error(message);
    }
  }

  async function handleDeleteAccount(userId: string) {
    try {
      const { error } = await supabase.rpc("admin_delete_account", { p_user_id: userId });
      if (error) throw error;
      toast.success("Account deleted");
      await fetchAccounts();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to delete account";
      toast.error(message);
    }
  }

  async function handleBulkDelete() {
    setBulkDeleting(true);
    try {
      const ids = Array.from(selectedIds).filter(id => id !== user?.id);
      if (ids.length === 0) {
        toast.error("No accounts selected for deletion");
        return;
      }
      const results = await Promise.allSettled(
        ids.map(id => supabase.rpc("admin_delete_account", { p_user_id: id }))
      );
      const failed = results.filter(r => r.status === "rejected").length;
      if (failed > 0) {
        toast.error(`Failed to delete ${failed} account(s)`);
      } else {
        toast.success(`Deleted ${ids.length} account(s)`);
      }
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      await fetchAccounts();
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleSetTrialEndDate(date: Date) {
    if (!extendTrialTarget) return;
    setExtendingTrial(true);
    try {
      const { error } = await supabase.rpc("admin_set_trial_end_date", {
        p_organization_id: extendTrialTarget.orgId,
        p_trial_ends_at: date.toISOString(),
      });
      if (error) throw error;
      toast.success(`Trial extended to ${date.toLocaleDateString("en-CA")}`);
      setExtendTrialTarget(null);
      await fetchAccounts();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to extend trial";
      toast.error(message);
    } finally {
      setExtendingTrial(false);
    }
  }

  const filteredAccounts = accounts.filter(acc =>
    acc.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    acc.email?.toLowerCase().includes(search.toLowerCase()) ||
    acc.id.toLowerCase().includes(search.toLowerCase()) ||
    acc.organization?.name?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/50 px-4 py-2">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => setBulkDeleteOpen(true)}
            disabled={Array.from(selectedIds).every(id => id === user?.id)}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete Selected
          </Button>
        </div>
      )}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, email, or organization..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>
      <div className="glass-card rounded-xl border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="min-w-[800px]">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-12">
                  <Checkbox
                    checked={filteredAccounts.length > 0 && filteredAccounts.every(acc => selectedIds.has(acc.id))}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setSelectedIds(new Set(filteredAccounts.map(acc => acc.id)));
                      } else {
                        setSelectedIds(new Set());
                      }
                    }}
                    aria-label="Select all accounts"
                  />
                </TableHead>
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
                  <TableCell className="w-12">
                    <Checkbox
                      checked={selectedIds.has(acc.id)}
                      onCheckedChange={(checked) => {
                        setSelectedIds(prev => {
                          const next = new Set(prev);
                          if (checked) next.add(acc.id);
                          else next.delete(acc.id);
                          return next;
                        });
                      }}
                      disabled={acc.id === user?.id}
                      aria-label={`Select ${acc.full_name || acc.email || acc.id}`}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <div>
                      <div>{acc.full_name || acc.email || "—"}</div>
                      {acc.full_name && acc.email && (
                        <div className="text-xs text-muted-foreground">{acc.email}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{acc.organization?.name || "—"}</TableCell>
                  <TableCell>
                    <Badge variant={acc.organization?.subscription_status === "active" ? "default" : "secondary"} className={acc.organization?.subscription_status === "trialing" ? "bg-warning/20 text-warning-foreground hover:bg-warning/30" : ""}>
                      {acc.organization?.subscription_status || "none"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {acc.organization?.trial_ends_at
                      ? new Date(acc.organization.trial_ends_at).toLocaleDateString()
                      : "—"}
                  </TableCell>
                  <TableCell className="space-x-2">
                    <div className="flex flex-wrap gap-2">
                      {acc.organization && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setExtendTrialTarget({
                              orgId: acc.organization!.id,
                              orgName: acc.organization!.name || acc.full_name || acc.email || acc.id,
                              trialEndsAt: acc.organization?.trial_ends_at ?? null,
                            })}
                          >
                            <CalendarIcon className="mr-1 h-3 w-3" />
                            Extend Trial
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleFreeAccount(acc.organization.id)}
                          >
                            Free
                          </Button>
                        </>
                      )}
                      {acc.id !== user?.id && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setSingleDeleteTarget(acc.id)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        onConfirm={handleBulkDelete}
        title={`Delete ${selectedIds.size} account(s)`}
        description={`This will permanently remove ${selectedIds.size} account(s) from the platform. This action cannot be undone.`}
        loading={bulkDeleting}
      />
      <ConfirmDeleteDialog
        open={!!singleDeleteTarget}
        onOpenChange={(open) => { if (!open) setSingleDeleteTarget(null); }}
        onConfirm={async () => {
          if (singleDeleteTarget) {
            await handleDeleteAccount(singleDeleteTarget);
            setSingleDeleteTarget(null);
          }
        }}
        title="Delete Account"
        description="This will permanently remove this account from the platform. This action cannot be undone."
      />
      {extendTrialTarget && (
        <ExtendTrialDialog
          open={!!extendTrialTarget}
          onOpenChange={(open) => { if (!open) setExtendTrialTarget(null); }}
          organizationId={extendTrialTarget.orgId}
          organizationName={extendTrialTarget.orgName}
          currentTrialEndsAt={extendTrialTarget.trialEndsAt}
          onConfirm={handleSetTrialEndDate}
          loading={extendingTrial}
        />
      )}
    </div>
  );
}