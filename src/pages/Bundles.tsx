import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Trash2, Search, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Card, TextInput, Select, Table, Badge, Skeleton, Modal, Text, Group, Stack, ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { Item, ItemBundle } from "@/types/inventory";

function useBundles() {
  return useQuery({
    queryKey: ["item_bundles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("item_bundles")
        .select("*")
        .order("bundle_item_code");
      if (error) throw error;
      return data as ItemBundle[];
    },
  });
}

function useItems() {
  return useQuery({
    queryKey: ["items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("*")
        .order("item_code");
      if (error) throw error;
      return data as Item[];
    },
  });
}

interface BundleComponentInput {
  component_item_code: string;
  quantity_required: number;
}

export default function Bundles() {
  const queryClient = useQueryClient();
  const { data: bundles, isLoading: bundlesLoading } = useBundles();
  const { data: items } = useItems();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedParent, setSelectedParent] = useState("");
  const [components, setComponents] = useState<BundleComponentInput[]>([
    { component_item_code: "", quantity_required: 1 },
  ]);

  const itemsByCode = useMemo(() => {
    const map = new Map<string, Item>();
    items?.forEach((item) => map.set(item.item_code, item));
    return map;
  }, [items]);

  const filteredBundles = useMemo(() => {
    if (!bundles) return [];
    if (!searchTerm) return bundles;
    const lower = searchTerm.toLowerCase();
    return bundles.filter(
      (b) =>
        b.bundle_item_code.toLowerCase().includes(lower) ||
        b.component_item_code.toLowerCase().includes(lower),
    );
  }, [bundles, searchTerm]);

  const groupedBundles = useMemo(() => {
    const groups = new Map<string, ItemBundle[]>();
    filteredBundles.forEach((b) => {
      const existing = groups.get(b.bundle_item_code) || [];
      existing.push(b);
      groups.set(b.bundle_item_code, existing);
    });
    return groups;
  }, [filteredBundles]);

  const createBundleMutation = useMutation({
    mutationFn: async (entries: Omit<ItemBundle, "id" | "organization_id" | "created_at">[]) => {
      const { error } = await supabase.from("item_bundles").insert(entries);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["item_bundles"] });
      notifications.show({ title: "Success", message: "Bundle created", color: "green" });
      resetForm();
      setDialogOpen(false);
    },
    onError: (error) => notifications.show({ title: "Error", message: `Failed to create bundle: ${error.message}`, color: "red" }),
  });

  function resetForm() {
    setSelectedParent("");
    setComponents([{ component_item_code: "", quantity_required: 1 }]);
  }

  function addComponentRow() {
    setComponents((prev) => [...prev, { component_item_code: "", quantity_required: 1 }]);
  }

  function removeComponentRow(index: number) {
    setComponents((prev) => prev.filter((_, i) => i !== index));
  }

  function updateComponent(index: number, field: keyof BundleComponentInput, value: string | number) {
    setComponents((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)),
    );
  }

  function validateAndSubmit() {
    if (!selectedParent) {
      notifications.show({ title: "Error", message: "Select a parent item", color: "red" });
      return;
    }

    const validComponents = components.filter((c) => c.component_item_code && c.quantity_required > 0);
    if (validComponents.length === 0) {
      notifications.show({ title: "Error", message: "Add at least one component with quantity > 0", color: "red" });
      return;
    }

    const unavailable: string[] = [];
    for (const comp of validComponents) {
      const item = itemsByCode.get(comp.component_item_code);
      if (!item) {
        unavailable.push(comp.component_item_code);
      }
    }
    if (unavailable.length > 0) {
      notifications.show({ title: "Error", message: `Unknown items: ${unavailable.join(", ")}`, color: "red" });
      return;
    }

    const selfRef = validComponents.find((c) => c.component_item_code === selectedParent);
    if (selfRef) {
      notifications.show({ title: "Error", message: "A bundle cannot contain itself as a component", color: "red" });
      return;
    }

    const entries = validComponents.map((c) => ({
      bundle_item_code: selectedParent,
      component_item_code: c.component_item_code,
      quantity_required: c.quantity_required,
    }));

    createBundleMutation.mutate(entries);
  }

  if (bundlesLoading) {
    return (
      <Stack gap="md" p="lg">
        <Skeleton height={40} width={256} />
        <Skeleton height={384} />
      </Stack>
    );
  }

  return (
    <Stack gap="lg" p="lg">
      <Group justify="space-between" align="center">
        <div>
          <Text size="xl" fw={700} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Package size={24} color="var(--mantine-color-emerald-6)" />
            Item Bundles
          </Text>
          <Text size="sm" c="dimmed" mt={4}>
            Define kit/bundle compositions linking parent items to their components
          </Text>
        </div>

        <Button color="emerald" onClick={() => setDialogOpen(true)} leftSection={<Plus size={16} />}>
          Add Bundle
        </Button>
      </Group>

      <TextInput
        placeholder="Search bundles…"
        leftSection={<Search size={16} />}
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        w={320}
      />

      {groupedBundles.size === 0 ? (
        <Card withBorder padding="xl">
          <Stack align="center" gap="sm" py="xl">
            <Package size={40} color="var(--mantine-color-dimmed)" style={{ opacity: 0.4 }} />
            <Text c="dimmed" ta="center">No bundles defined yet. Create one to link parent items with their components.</Text>
          </Stack>
        </Card>
      ) : (
        <Stack gap="md">
          {Array.from(groupedBundles.entries()).map(([parentCode, rows]) => {
            const parentItem = itemsByCode.get(parentCode);
            return (
              <Card key={parentCode} withBorder padding={0}>
                <Card.Section withBorder p="md">
                  <Text size="md" fw={500} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Package size={16} color="var(--mantine-color-emerald-6)" />
                    {parentCode}
                    {parentItem && (
                      <Text component="span" fw={400} c="dimmed">— {parentItem.description}</Text>
                    )}
                    <Badge variant="light">{rows.length} component{rows.length !== 1 ? "s" : ""}</Badge>
                  </Text>
                </Card.Section>
                <Table>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th style={{ paddingLeft: 24 }}>Component</Table.Th>
                      <Table.Th>Description</Table.Th>
                      <Table.Th style={{ textAlign: "right" }}>Qty Required</Table.Th>
                      <Table.Th style={{ textAlign: "right" }}>Available</Table.Th>
                      <Table.Th>Status</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {rows.map((row) => {
                      const compItem = itemsByCode.get(row.component_item_code);
                      const available = compItem?.amount ?? 0;
                      const sufficient = available >= row.quantity_required;
                      return (
                        <Table.Tr key={row.id}>
                          <Table.Td style={{ paddingLeft: 24 }} fw={500}>{row.component_item_code}</Table.Td>
                          <Table.Td c="dimmed">
                            {compItem?.description ?? "Unknown item"}
                          </Table.Td>
                          <Table.Td style={{ textAlign: "right" }}>{row.quantity_required}</Table.Td>
                          <Table.Td style={{ textAlign: "right" }}>{available}</Table.Td>
                          <Table.Td>
                            {sufficient ? (
                              <Badge color="emerald" variant="light">
                                Sufficient
                              </Badge>
                            ) : (
                              <Badge color="red" variant="light" leftSection={<AlertTriangle size={12} />}>
                                Short
                              </Badge>
                            )}
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              </Card>
            );
          })}
        </Stack>
      )}

      <Modal opened={dialogOpen} onClose={() => setDialogOpen(false)} title="Create Bundle" size="lg">
        <Stack gap="md" py="sm">
          <Select
            label="Parent Item"
            value={selectedParent || null}
            onChange={(v) => setSelectedParent(v || "")}
            data={items?.map((item) => ({ value: item.item_code, label: `${item.item_code} — ${item.description}` })) || []}
            placeholder="Select the bundle/kit item"
            searchable
          />

          <Stack gap="sm">
            <Group justify="space-between" align="center">
              <Text size="sm" fw={500}>Components</Text>
              <Button variant="default" size="compact-xs" onClick={addComponentRow} leftSection={<Plus size={12} />}>
                Add Row
              </Button>
            </Group>

            {components.map((comp, idx) => (
              <Group key={idx} align="flex-end" gap="xs">
                <div style={{ flex: 1 }}>
                  {idx === 0 && <Text size="xs" c="dimmed" mb={4}>Item</Text>}
                  <Select
                    value={comp.component_item_code || null}
                    onChange={(v) => updateComponent(idx, "component_item_code", v || "")}
                    data={items
                      ?.filter((i) => i.item_code !== selectedParent)
                      .map((item) => ({ value: item.item_code, label: `${item.item_code} — ${item.description} (Qty: ${item.amount})` })) || []}
                    placeholder="Component item"
                    searchable
                  />
                </div>
                <div style={{ width: 96 }}>
                  {idx === 0 && <Text size="xs" c="dimmed" mb={4}>Qty</Text>}
                  <TextInput
                    type="number"
                    min={1}
                    value={comp.quantity_required}
                    onChange={(e) =>
                      updateComponent(idx, "quantity_required", Math.max(1, parseInt(e.target.value) || 1))
                    }
                  />
                </div>
                {components.length > 1 && (
                  <ActionIcon variant="subtle" color="red" onClick={() => removeComponentRow(idx)} size="lg" mb={4}>
                    <Trash2 size={16} />
                  </ActionIcon>
                )}
              </Group>
            ))}
          </Stack>

          <Button color="emerald" fullWidth onClick={validateAndSubmit} disabled={createBundleMutation.isPending}>
            {createBundleMutation.isPending ? "Creating…" : "Create Bundle"}
          </Button>
        </Stack>
      </Modal>
    </Stack>
  );
}