import { useState } from "react";
import { Plus, Hash, Box, AlertTriangle } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, TextInput, Select, Table, Badge, Skeleton, Modal, Tabs, Text, Group, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { supabase } from "@/integrations/supabase/client";
import type { SerialNumber, BatchLot } from "@/types/inventory";

function useSerialNumbers() {
  return useQuery({
    queryKey: ["serial-numbers"],
    queryFn: async () => {
      const { data: orgId, error: orgError } = await supabase.rpc("get_current_organization_id");
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");
      const { data, error } = await supabase
        .from("serial_numbers")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as SerialNumber[];
    },
  });
}

function useCreateSerial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { item_code: string; serial_number: string }) => {
      const { data: orgId, error: orgError } = await supabase.rpc("get_current_organization_id");
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");
      const { data, error } = await supabase
        .from("serial_numbers")
        .insert({ organization_id: orgId, ...input, status: "available" })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["serial-numbers"] });
      notifications.show({ title: "Success", message: "Serial number created", color: "green" });
    },
    onError: (e: Error) => notifications.show({ title: "Error", message: e.message, color: "red" }),
  });
}

function useUpdateSerialStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: SerialNumber["status"] }) => {
      const { error } = await supabase
        .from("serial_numbers")
        .update({ status })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["serial-numbers"] });
      notifications.show({ title: "Success", message: "Status updated", color: "green" });
    },
    onError: (e: Error) => notifications.show({ title: "Error", message: e.message, color: "red" }),
  });
}

function useBatchLots() {
  return useQuery({
    queryKey: ["batch-lots"],
    queryFn: async () => {
      const { data: orgId, error: orgError } = await supabase.rpc("get_current_organization_id");
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");
      const { data, error } = await supabase
        .from("batch_lots")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as BatchLot[];
    },
  });
}

function useCreateBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { item_code: string; lot_number: string; quantity: number; expiry_date: string | null }) => {
      const { data: orgId, error: orgError } = await supabase.rpc("get_current_organization_id");
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");
      const { data, error } = await supabase
        .from("batch_lots")
        .insert({ organization_id: orgId, ...input })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["batch-lots"] });
      notifications.show({ title: "Success", message: "Batch lot created", color: "green" });
    },
    onError: (e: Error) => notifications.show({ title: "Error", message: e.message, color: "red" }),
  });
}

const STATUS_COLORS: Record<SerialNumber["status"], string> = {
  available: "emerald",
  sold: "gray",
  returned: "yellow",
  defective: "red",
};

function CreateSerialDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [itemCode, setItemCode] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const create = useCreateSerial();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !serialNumber.trim()) {
      notifications.show({ title: "Error", message: "Item code and serial number are required", color: "red" });
      return;
    }
    create.mutate({ item_code: itemCode.trim(), serial_number: serialNumber.trim() }, {
      onSuccess: () => { setItemCode(""); setSerialNumber(""); onOpenChange(false); },
    });
  };

  return (
    <Modal opened={open} onClose={() => onOpenChange(false)} title="Add Serial Number">
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <TextInput label="Item Code" value={itemCode} onChange={e => setItemCode(e.target.value)} placeholder="e.g. WDG-001" />
          <TextInput label="Serial Number" value={serialNumber} onChange={e => setSerialNumber(e.target.value)} placeholder="e.g. SN-2026-0001" />
          <Group justify="flex-end" gap="sm">
            <Button variant="default" type="button" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create"}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function CreateBatchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [itemCode, setItemCode] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [quantity, setQuantity] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const create = useCreateBatch();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !lotNumber.trim() || !quantity) {
      notifications.show({ title: "Error", message: "Item code, lot number, and quantity are required", color: "red" });
      return;
    }
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
      notifications.show({ title: "Error", message: "Quantity must be a positive number", color: "red" });
      return;
    }
    create.mutate({
      item_code: itemCode.trim(),
      lot_number: lotNumber.trim(),
      quantity: qty,
      expiry_date: expiryDate || null,
    }, {
      onSuccess: () => { setItemCode(""); setLotNumber(""); setQuantity(""); setExpiryDate(""); onOpenChange(false); },
    });
  };

  return (
    <Modal opened={open} onClose={() => onOpenChange(false)} title="Add Batch Lot">
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <TextInput label="Item Code" value={itemCode} onChange={e => setItemCode(e.target.value)} placeholder="e.g. WDG-001" />
          <TextInput label="Lot Number" value={lotNumber} onChange={e => setLotNumber(e.target.value)} placeholder="e.g. LOT-2026-A" />
          <TextInput label="Quantity" type="number" min={1} value={quantity} onChange={e => setQuantity(e.target.value)} />
          <TextInput label="Expiry Date (optional)" type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} />
          <Group justify="flex-end" gap="sm">
            <Button variant="default" type="button" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create"}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export default function SerialBatch() {
  const [serialDialogOpen, setSerialDialogOpen] = useState(false);
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);

  const serials = useSerialNumbers();
  const batches = useBatchLots();
  const updateStatus = useUpdateSerialStatus();

  const isExpired = (dateStr: string | null) => {
    if (!dateStr) return false;
    return new Date(dateStr) < new Date();
  };

  return (
    <Stack gap="lg">
      <Tabs defaultValue="serials">
        <Tabs.List>
          <Tabs.Tab value="serials" leftSection={<Hash size={16} />}>Serial Numbers</Tabs.Tab>
          <Tabs.Tab value="batches" leftSection={<Box size={16} />}>Batch Lots</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="serials" pt="md">
          <Card withBorder padding="md">
            <Group justify="space-between" align="center" mb="md">
              <Text size="lg" fw={500}>Serial Numbers</Text>
              <Button onClick={() => setSerialDialogOpen(true)} leftSection={<Plus size={16} />}>Add Serial</Button>
            </Group>
            {serials.isLoading ? (
              <Stack gap="xs">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={40} />)}</Stack>
            ) : !serials.data?.length ? (
              <Text c="dimmed" py="xl" ta="center">No serial numbers recorded.</Text>
            ) : (
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Serial Number</Table.Th>
                    <Table.Th>Item Code</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th style={{ textAlign: "right" }}>Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {serials.data.map(s => (
                    <Table.Tr key={s.id}>
                      <Table.Td ff="monospace">{s.serial_number}</Table.Td>
                      <Table.Td>{s.item_code}</Table.Td>
                      <Table.Td>
                        <Badge color={STATUS_COLORS[s.status]}>{s.status}</Badge>
                      </Table.Td>
                      <Table.Td style={{ textAlign: "right" }}>
                        <Select
                          value={s.status}
                          onChange={(v) => v && updateStatus.mutate({ id: s.id, status: v as SerialNumber["status"] })}
                          data={[
                            { value: "available", label: "Available" },
                            { value: "sold", label: "Sold" },
                            { value: "returned", label: "Returned" },
                            { value: "defective", label: "Defective" },
                          ]}
                          w={128}
                          ml="auto"
                          allowDeselect={false}
                        />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="batches" pt="md">
          <Card withBorder padding="md">
            <Group justify="space-between" align="center" mb="md">
              <Text size="lg" fw={500}>Batch Lots</Text>
              <Button onClick={() => setBatchDialogOpen(true)} leftSection={<Plus size={16} />}>Add Batch</Button>
            </Group>
            {batches.isLoading ? (
              <Stack gap="xs">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} height={40} />)}</Stack>
            ) : !batches.data?.length ? (
              <Text c="dimmed" py="xl" ta="center">No batch lots recorded.</Text>
            ) : (
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Lot Number</Table.Th>
                    <Table.Th>Item Code</Table.Th>
                    <Table.Th>Quantity</Table.Th>
                    <Table.Th>Expiry Date</Table.Th>
                    <Table.Th style={{ textAlign: "right" }}>Status</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {batches.data.map(b => {
                    const expired = isExpired(b.expiry_date);
                    return (
                      <Table.Tr key={b.id} style={{ backgroundColor: expired ? "var(--mantine-color-red-0)" : undefined }}>
                        <Table.Td ff="monospace">{b.lot_number}</Table.Td>
                        <Table.Td>{b.item_code}</Table.Td>
                        <Table.Td>{b.quantity}</Table.Td>
                        <Table.Td>{b.expiry_date ?? "—"}</Table.Td>
                        <Table.Td style={{ textAlign: "right" }}>
                          {expired && (
                            <Badge color="red" leftSection={<AlertTriangle size={12} />}>Expired</Badge>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            )}
          </Card>
        </Tabs.Panel>
      </Tabs>

      <CreateSerialDialog open={serialDialogOpen} onOpenChange={setSerialDialogOpen} />
      <CreateBatchDialog open={batchDialogOpen} onOpenChange={setBatchDialogOpen} />
    </Stack>
  );
}