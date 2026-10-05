import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Shield, Trash2 } from "lucide-react";
import { ConfirmDeleteDialog } from "@/components/admin/ConfirmDeleteDialog";

interface PlatformAdmin {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

const PROTECTED_ADMIN_ID = "f7b58bef-704e-4f82-9344-85efde3a611f";

export default function AdminAdmins() {
  const [admins, setAdmins] = useState<PlatformAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlatformAdmin | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchAdmins();
  }, []);

  async function fetchAdmins() {
    try {
      const { data, error } = await supabase.rpc("admin_list_platform_admins");
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Malformed platform admins payload");
      setAdmins(data as unknown as PlatformAdmin[]);
    } catch (err) {
      toast.error("Failed to load platform admins");
    } finally {
      setLoading(false);
    }
  }

  async function handleInvite() {
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;
    setInviting(true);
    try {
      const { error } = await supabase.rpc("admin_promote_by_email", { p_email: email });
      if (error) throw error;
      toast.success(`${email} promoted to platform admin`);
      setInviteEmail("");
      await fetchAdmins();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to promote user";
      toast.error(message);
    } finally {
      setInviting(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc("admin_delete_platform_admin", { p_user_id: deleteTarget.id });
      if (error) throw error;
      toast.success(`${deleteTarget.email} removed as platform admin`);
      setDeleteTarget(null);
      await fetchAdmins();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to remove admin";
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-xl border border-border/50 p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Invite Platform Admin
        </h2>
        <div className="flex gap-2 max-w-md">
          <Input
            type="email"
            placeholder="user@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleInvite()}
          />
          <Button onClick={handleInvite} disabled={!inviteEmail.trim() || inviting}>
            {inviting ? "Promoting..." : "Promote"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          User must already be registered. Promotes an existing account to platform admin.
        </p>
      </div>

      <div className="glass-card rounded-xl border border-border/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="w-[100px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {admins.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                  No platform admins found
                </TableCell>
              </TableRow>
            ) : (
              admins.map((admin) => {
                const isProtected = admin.id === PROTECTED_ADMIN_ID;
                return (
                  <TableRow key={admin.id}>
                    <TableCell>{admin.full_name || "—"}</TableCell>
                    <TableCell>{admin.email}</TableCell>
                    <TableCell>{new Date(admin.created_at).toLocaleDateString("en-CA")}</TableCell>
                    <TableCell>
                      {!isProtected && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(admin)}
                          title="Remove admin"
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {deleteTarget && (
        <ConfirmDeleteDialog
          open={!!deleteTarget}
          onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
          title={`Remove ${deleteTarget.email}?`}
          description="This will revoke platform admin privileges. Organization membership and role will remain unchanged."
          onConfirm={handleDelete}
          loading={deleting}
        />
      )}
    </div>
  );
}