import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button, TextInput, Table, Loader, Text, Group, Stack, ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Shield, Trash2 } from "lucide-react";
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
      notifications.show({ title: "Error", message: "Failed to load platform admins", color: "red" });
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
      notifications.show({ title: "Success", message: `${email} promoted to platform admin`, color: "green" });
      setInviteEmail("");
      await fetchAdmins();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to promote user";
      notifications.show({ title: "Error", message, color: "red" });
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
      notifications.show({ title: "Success", message: `${deleteTarget.email} removed as platform admin`, color: "green" });
      setDeleteTarget(null);
      await fetchAdmins();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to remove admin";
      notifications.show({ title: "Error", message, color: "red" });
    } finally {
      setDeleting(false);
    }
  }

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><Loader size="lg" /></div>;

  return (
    <Stack gap="lg">
      <div className="glass-card rounded-xl border border-border/50 p-6">
        <Group gap="xs" mb="md">
          <Shield size={20} />
          <Text size="lg" fw={600}>Invite Platform Admin</Text>
        </Group>
        <Group gap="xs" align="flex-end" maw={400}>
          <TextInput
            type="email"
            placeholder="user@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleInvite()}
            style={{ flex: 1 }}
          />
          <Button onClick={handleInvite} disabled={!inviteEmail.trim() || inviting}>
            {inviting ? "Promoting..." : "Promote"}
          </Button>
        </Group>
        <Text size="xs" c="dimmed" mt="xs">
          User must already be registered. Promotes an existing account to platform admin.
        </Text>
      </div>

      <div className="glass-card rounded-xl border border-border/50 overflow-hidden">
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Email</Table.Th>
              <Table.Th>Created</Table.Th>
              <Table.Th w={100}>Actions</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {admins.length === 0 ? (
              <Table.Tr>
                <Table.Td colSpan={4} ta="center" py="xl" c="dimmed">
                  No platform admins found
                </Table.Td>
              </Table.Tr>
            ) : (
              admins.map((admin) => {
                const isProtected = admin.id === PROTECTED_ADMIN_ID;
                return (
                  <Table.Tr key={admin.id}>
                    <Table.Td>{admin.full_name || "—"}</Table.Td>
                    <Table.Td>{admin.email}</Table.Td>
                    <Table.Td>{new Date(admin.created_at).toLocaleDateString("en-CA")}</Table.Td>
                    <Table.Td>
                      {!isProtected && (
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          onClick={() => setDeleteTarget(admin)}
                          title="Remove admin"
                        >
                          <Trash2 size={16} />
                        </ActionIcon>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })
            )}
          </Table.Tbody>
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
    </Stack>
  );
}