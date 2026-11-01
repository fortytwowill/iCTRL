import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button, TextInput, Table, Loader, Text, Group, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Search, Building2, Users, Trash2 } from "lucide-react";
import { ConfirmDeleteDialog } from "@/components/admin/ConfirmDeleteDialog";

interface OrganizationData {
  id: string;
  name: string;
  created_at: string;
  user_count: number;
  owner: {
    email: string;
    full_name: string | null;
  } | null;
}

export default function AdminAccounts() {
  const { isPlatformAdmin } = useAuth();
  const [organizations, setOrganizations] = useState<OrganizationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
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
      notifications.show({ title: "Error", message, color: "red" });
    } finally {
      setLoading(false);
    }
  }

  async function handleFreeAccount(orgId: string) {
    try {
      const { error } = await supabase.rpc("admin_free_account", { p_organization_id: orgId });
      if (error) throw error;
      notifications.show({ title: "Success", message: "Account freed", color: "green" });
      await fetchOrganizations();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to free account";
      notifications.show({ title: "Error", message, color: "red" });
    }
  }

  async function handleDeleteOrganization() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.rpc("admin_delete_organization", { p_organization_id: deleteTarget.id });
      if (error) throw error;
      notifications.show({ title: "Success", message: `Organization "${deleteTarget.name}" deleted`, color: "green" });
      setDeleteTarget(null);
      await fetchOrganizations();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to delete organization";
      notifications.show({ title: "Error", message, color: "red" });
    } finally {
      setDeleting(false);
    }
  }

  const filteredOrgs = organizations.filter(org =>
    org.name?.toLowerCase().includes(search.toLowerCase()) ||
    org.owner?.email?.toLowerCase().includes(search.toLowerCase()) ||
    org.owner?.full_name?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div style={{ display: "flex", justifyContent: "center", padding: 32 }}><Loader size="lg" /></div>;

  return (
    <Stack gap="lg">
      <TextInput
        placeholder="Search by organization name or owner..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        leftSection={<Search size={16} />}
      />
      <div className="glass-card rounded-xl border border-border/50 overflow-hidden">
        <div style={{ overflowX: "auto" }}>
          <Table striped highlightOnHover miw={800}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th fw={600}>Organization</Table.Th>
                <Table.Th fw={600}>Owner</Table.Th>
                <Table.Th fw={600}>Users</Table.Th>
                <Table.Th fw={600}>Actions</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {filteredOrgs.length === 0 ? (
                <Table.Tr>
                  <Table.Td colSpan={4} ta="center" py="xl" c="dimmed">
                    No organizations found
                  </Table.Td>
                </Table.Tr>
              ) : (
                filteredOrgs.map((org) => (
                  <Table.Tr key={org.id}>
                    <Table.Td fw={500}>
                      <Group gap="xs" wrap="nowrap">
                        <Building2 size={16} className="text-muted-foreground" />
                        {org.name}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      {org.owner ? (
                        <div>
                          <Text>{org.owner.full_name || "—"}</Text>
                          <Text size="xs" c="dimmed">{org.owner.email}</Text>
                        </div>
                      ) : (
                        <Text c="dimmed">—</Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Users size={12} className="text-muted-foreground" />
                        {org.user_count}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group gap="xs" wrap="wrap">
                        <Button size="xs" variant="light" onClick={() => handleFreeAccount(org.id)}>
                          Free
                        </Button>
                        <Button
                          size="xs"
                          variant="filled"
                          color="red"
                          onClick={() => setDeleteTarget({ id: org.id, name: org.name })}
                          leftSection={<Trash2 size={12} />}
                        >
                          Delete
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))
              )}
            </Table.Tbody>
          </Table>
        </div>
      </div>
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
    </Stack>
  );
}