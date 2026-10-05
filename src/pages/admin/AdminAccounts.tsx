import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Search, CalendarIcon, Building2, Users, Trash2 } from "lucide-react";
import { ExtendTrialDialog } from "@/components/admin/ExtendTrialDialog";
import { ConfirmDeleteDialog } from "@/components/admin/ConfirmDeleteDialog";

interface OrganizationData {
  id: string;
  name: string;
  created_at: string;
  user_count: number;
  subscription: {
    status: string;
    trial_ends_at: string | null;
    plan: string;
  } | null;
  owner: {
    id: string;
    full_name: string | null;
    email: string;
  } | null;
}

export default function AdminAccounts() {
  const { isPlatformAdmin } = useAuth();
  const [organizations, setOrganizations] = useState<OrganizationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [extendTrialTarget, setExtendTrialTarget] = useState<{ orgId: string; orgName: string; trialEndsAt?: string | null } | null>(null);
  const [extendingTrial, setExtendingTrial] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (isPlatformAdmin) fetchOrganizations();
  }, [isPlatformAdmin]);

  async function fetchOrganizations() {
    try {
      const { data, error } = await supabase.rpc("admin_list_organizations");
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Malformed organizations payload");
      setOrganizations(data as unknown as OrganizationData[]);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load organizations";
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
      await fetchOrganizations();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to free account";
      toast.error(message);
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
      await fetchOrganizations();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to extend trial";
      toast.error(message);
    } finally {
      setExtendingTrial(false);
    }
  }

  async function handleDeleteOrganization() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc("admin_delete_organization", { p_organization_id: deleteTarget.id });
      if (error) throw error;
      toast.success(`Organization "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      await fetchOrganizations();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to delete organization";
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  const filteredOrgs = organizations.filter(org =>
    org.name?.toLowerCase().includes(search.toLowerCase()) ||
    org.owner?.email?.toLowerCase().includes(search.toLowerCase()) ||
    org.owner?.full_name?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by organization name or owner..."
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
                <TableHead className="font-semibold text-foreground">Organization</TableHead>
                <TableHead className="font-semibold text-foreground">Owner</TableHead>
                <TableHead className="font-semibold text-foreground">Users</TableHead>
                <TableHead className="font-semibold text-foreground">Status</TableHead>
                <TableHead className="font-semibold text-foreground">Trial Ends</TableHead>
                <TableHead className="font-semibold text-foreground">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrgs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No organizations found
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrgs.map((org) => (
                  <TableRow key={org.id} className="hover:bg-muted/50">
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        {org.name}
                      </div>
                    </TableCell>
                    <TableCell>
                      {org.owner ? (
                        <div>
                          <div>{org.owner.full_name || "—"}</div>
                          <div className="text-xs text-muted-foreground">{org.owner.email}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Users className="h-3 w-3 text-muted-foreground" />
                        {org.user_count}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={org.subscription?.status === "active" ? "default" : "secondary"}
                        className={org.subscription?.status === "trialing" ? "bg-warning/20 text-warning-foreground hover:bg-warning/30" : ""}
                      >
                        {org.subscription?.status || "none"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {org.subscription?.trial_ends_at
                        ? new Date(org.subscription.trial_ends_at).toLocaleDateString("en-CA")
                        : "—"}
                    </TableCell>
                    <TableCell className="space-x-2">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setExtendTrialTarget({
                            orgId: org.id,
                            orgName: org.name,
                            trialEndsAt: org.subscription?.trial_ends_at ?? null,
                          })}
                        >
                          <CalendarIcon className="mr-1 h-3 w-3" />
                          Extend Trial
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleFreeAccount(org.id)}
                        >
                          Free
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setDeleteTarget({ id: org.id, name: org.name })}
                        >
                          <Trash2 className="mr-1 h-3 w-3" /> Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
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
      {deleteTarget && (
        <ConfirmDeleteDialog
          open={!!deleteTarget}
          onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
          title="Delete Organization"
          description={`Are you sure you want to delete "${deleteTarget?.name}"? This will soft-delete the organization and all associated data.`}
          onConfirm={handleDeleteOrganization}
          loading={deleting}
        />
      )}
    </div>
  );
}