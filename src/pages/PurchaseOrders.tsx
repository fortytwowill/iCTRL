import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  FileText,
  PackageCheck,
  XCircle,
  ChevronDown,
  ChevronUp,
  Trash2,
} from "lucide-react";
import { Button, Card, TextInput, Select, Table, Badge, Skeleton, Modal, Text, Group, Stack, NumberInput, ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { supabase } from "@/integrations/supabase/client";
import { useVendors, useItems } from "@/hooks/useInventory";
import type { PurchaseOrder, POLineItem, Vendor, Item } from "@/types/inventory";

function usePurchaseOrders() {
  return useQuery({
    queryKey: ["purchase_orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, vendors(id, name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as (PurchaseOrder & { vendors?: Pick<Vendor, "id" | "name"> | null })[];
    },
  });
}

function usePOLineItems(poId: string | null) {
  return useQuery({
    queryKey: ["po_line_items", poId],
    enabled: !!poId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("po_line_items")
        .select("*")
        .eq("purchase_order_id", poId!)
        .order("item_code");
      if (error) throw error;
      return data as POLineItem[];
    },
  });
}

interface CreatePOInput {
  vendor_id: string;
  order_date: string;
  expected_delivery: string | null;
  line_items: { item_code: string; quantity: number; unit_price: number }[];
}

function useCreatePO() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePOInput) => {
      const { data: orgId, error: orgError } = await supabase.rpc("get_current_organization_id");
      if (orgError) throw orgError;
      if (!orgId) throw new Error("No organization found");
      const totalAmount = input.line_items.reduce(
        (sum, li) => sum + li.quantity * li.unit_price,
        0
      );
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const randomSuffix = Math.floor(Math.random() * 9000 + 1000);
      const poNumber = `PO-${dateStr}-${randomSuffix}`;

      const { data: po, error: poError } = await supabase
        .from("purchase_orders")
        .insert({
          organization_id: orgId,
          po_number: poNumber,
          vendor_id: input.vendor_id,
          status: "draft",
          order_date: input.order_date,
          expected_delivery: input.expected_delivery,
          total_amount: totalAmount,
        })
        .select()
        .single();
      if (poError) throw poError;

      if (input.line_items.length > 0) {
        const lines = input.line_items.map((li) => ({
          purchase_order_id: po.id,
          item_code: li.item_code,
          quantity: li.quantity,
          unit_price: li.unit_price,
          received_quantity: 0,
        }));
        const { error: lineError } = await supabase.from("po_line_items").insert(lines);
        if (lineError) throw lineError;
      }
      return po;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["purchase_orders"] });
      notifications.show({ title: "Success", message: "Purchase order created", color: "green" });
    },
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
  });
}

interface ReceivePOInput {
  poId: string;
  lineItems: { id: string; received_quantity: number }[];
}

function useReceivePO() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReceivePOInput) => {
      for (const li of input.lineItems) {
        const { error } = await supabase
          .from("po_line_items")
          .update({ received_quantity: li.received_quantity })
          .eq("id", li.id);
        if (error) throw error;
      }
      const { data: lines } = await supabase
        .from("po_line_items")
        .select("quantity, received_quantity")
        .eq("purchase_order_id", input.poId);
      const allReceived = lines?.every((l) => l.received_quantity >= l.quantity);
      if (allReceived) {
        await supabase
          .from("purchase_orders")
          .update({ status: "received" })
          .eq("id", input.poId);
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["purchase_orders"] });
      qc.invalidateQueries({ queryKey: ["po_line_items", vars.poId] });
      notifications.show({ title: "Success", message: "Received quantities updated", color: "green" });
    },
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
  });
}

function useClosePO() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (poId: string) => {
      const { error } = await supabase
        .from("purchase_orders")
        .update({ status: "closed" })
        .eq("id", poId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["purchase_orders"] });
      notifications.show({ title: "Success", message: "Purchase order closed", color: "green" });
    },
    onError: (err: Error) => notifications.show({ title: "Error", message: err.message, color: "red" }),
  });
}

const STATUS_COLORS: Record<string, string> = {
  draft: "gray",
  sent: "blue",
  received: "emerald",
  closed: "dark",
};

export default function PurchaseOrdersPage() {
  const [search, setSearch] = useState("");
  const [expandedPoId, setExpandedPoId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [closeConfirmId, setCloseConfirmId] = useState<string | null>(null);

  const { data: pos, isLoading } = usePurchaseOrders();
  const { data: vendors } = useVendors();
  const { data: items } = useItems();

  const filteredPOs = useMemo(() => {
    if (!pos) return [];
    const q = search.toLowerCase();
    return pos.filter(
      (po) =>
        po.po_number.toLowerCase().includes(q) ||
        po.vendors?.name?.toLowerCase().includes(q) ||
        po.status.includes(q)
    );
  }, [pos, search]);

  const [newVendorId, setNewVendorId] = useState("");
  const [newOrderDate, setNewOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [newExpectedDelivery, setNewExpectedDelivery] = useState("");
  const [newLines, setNewLines] = useState<{ item_code: string; quantity: number; unit_price: number }[]>([
    { item_code: "", quantity: 1, unit_price: 0 },
  ]);
  const createPO = useCreatePO();

  const addLine = () => setNewLines([...newLines, { item_code: "", quantity: 1, unit_price: 0 }]);
  const removeLine = (idx: number) => setNewLines(newLines.filter((_, i) => i !== idx));
  const updateLine = (idx: number, field: string, value: string | number) => {
    const updated = [...newLines];
    (updated[idx] as Record<string, unknown>)[field] = value;
    setNewLines(updated);
  };

  const handleCreate = () => {
    if (!newVendorId) { notifications.show({ title: "Error", message: "Select a vendor", color: "red" }); return; }
    const validLines = newLines.filter((l) => l.item_code && l.quantity > 0);
    if (validLines.length === 0) { notifications.show({ title: "Error", message: "Add at least one line item", color: "red" }); return; }
    createPO.mutate(
      {
        vendor_id: newVendorId,
        order_date: newOrderDate,
        expected_delivery: newExpectedDelivery || null,
        line_items: validLines,
      },
      {
        onSuccess: () => {
          setCreateOpen(false);
          setNewLines([{ item_code: "", quantity: 1, unit_price: 0 }]);
          setNewVendorId("");
          setNewExpectedDelivery("");
        },
      }
    );
  };

  const [receivePoId, setReceivePoId] = useState<string | null>(null);
  const [receiveLines, setReceiveLines] = useState<{ id: string; received_quantity: number }[]>([]);
  const { data: expandedLines } = usePOLineItems(expandedPoId);
  const receivePO = useReceivePO();

  const openReceiveDialog = (poId: string, lines: POLineItem[]) => {
    setReceivePoId(poId);
    setReceiveLines(lines.map((l) => ({ id: l.id, received_quantity: l.received_quantity })));
    setReceiveOpen(true);
  };

  const handleReceive = () => {
    if (!receivePoId) return;
    receivePO.mutate(
      { poId: receivePoId, lineItems: receiveLines },
      { onSuccess: () => setReceiveOpen(false) }
    );
  };

  const closePO = useClosePO();
  const handleCloseConfirm = () => {
    if (!closeConfirmId) return;
    closePO.mutate(closeConfirmId, { onSuccess: () => setCloseConfirmId(null) });
  };

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <Text size="xl" fw={700}>Purchase Orders</Text>
        <Button onClick={() => setCreateOpen(true)} leftSection={<Plus size={16} />}>
          Create PO
        </Button>
      </Group>

      <Card withBorder padding="md">
        <Stack gap="md">
          <Text size="lg" fw={500} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileText size={20} />
            All Purchase Orders
          </Text>
          <TextInput
            placeholder="Search by PO number, vendor, or status…"
            leftSection={<Search size={16} />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            w={320}
          />
          
          {isLoading ? (
            <Stack gap="xs">
              {[1, 2, 3].map((i) => <Skeleton key={i} height={40} />)}
            </Stack>
          ) : filteredPOs.length === 0 ? (
            <Text c="dimmed" py="xl" ta="center">No purchase orders found.</Text>
          ) : (
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th style={{ width: 32 }} />
                  <Table.Th>PO Number</Table.Th>
                  <Table.Th>Vendor</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Order Date</Table.Th>
                  <Table.Th style={{ textAlign: "right" }}>Total Amount</Table.Th>
                  <Table.Th style={{ textAlign: "right" }}>Actions</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filteredPOs.map((po) => (
                  <>
                    <Table.Tr
                      key={po.id}
                      style={{ cursor: "pointer" }}
                      onClick={() => setExpandedPoId(expandedPoId === po.id ? null : po.id)}
                    >
                      <Table.Td>
                        {expandedPoId === po.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </Table.Td>
                      <Table.Td fw={500}>{po.po_number}</Table.Td>
                      <Table.Td>{po.vendors?.name ?? "—"}</Table.Td>
                      <Table.Td>
                        <Badge color={STATUS_COLORS[po.status] ?? "gray"}>{po.status}</Badge>
                      </Table.Td>
                      <Table.Td>{po.order_date}</Table.Td>
                      <Table.Td style={{ textAlign: "right" }}>
                        ${Number(po.total_amount).toFixed(2)}
                      </Table.Td>
                      <Table.Td style={{ textAlign: "right" }}>
                        <Group gap="xs" justify="flex-end" onClick={(e) => e.stopPropagation()}>
                          {(po.status === "draft" || po.status === "sent") && (
                            <Button
                              variant="default"
                              size="compact-xs"
                              onClick={() => setExpandedPoId(po.id)}
                              leftSection={<PackageCheck size={12} />}
                            >
                              Receive
                            </Button>
                          )}
                          {po.status !== "closed" && (
                            <Button
                              variant="subtle"
                              size="compact-xs"
                              onClick={() => setCloseConfirmId(po.id)}
                              leftSection={<XCircle size={12} />}
                            >
                              Close
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                    {expandedPoId === po.id && (
                      <Table.Tr key={`${po.id}-detail`}>
                        <Table.Td colSpan={7} style={{ backgroundColor: "var(--mantine-color-gray-0)", padding: 16 }}>
                          <ExpandedPODetail
                            poId={po.id}
                            onReceive={(lines) => openReceiveDialog(po.id, lines)}
                          />
                        </Table.Td>
                      </Table.Tr>
                    )}
                  </>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Stack>
      </Card>

      <Modal opened={createOpen} onClose={() => setCreateOpen(false)} title="Create Purchase Order" size="lg">
        <Stack gap="md" py="sm">
          <Group grow>
            <Select
              label="Vendor"
              value={newVendorId || null}
              onChange={(v) => setNewVendorId(v || "")}
              data={vendors?.map((v) => ({ value: v.id, label: v.name })) || []}
              placeholder="Select vendor"
              searchable
            />
            <TextInput
              label="Order Date"
              type="date"
              value={newOrderDate}
              onChange={(e) => setNewOrderDate(e.target.value)}
            />
          </Group>
          <TextInput
            label="Expected Delivery (optional)"
            type="date"
            value={newExpectedDelivery}
            onChange={(e) => setNewExpectedDelivery(e.target.value)}
          />

          <Stack gap="xs">
            <Text size="sm" fw={500}>Line Items</Text>
            {newLines.map((line, idx) => (
              <Group key={idx} gap="xs" align="flex-end">
                <div style={{ flex: 1 }}>
                  {idx === 0 && <Text size="xs" c="dimmed" mb={4}>Item</Text>}
                  <Select
                    value={line.item_code || null}
                    onChange={(v) => updateLine(idx, "item_code", v || "")}
                    data={items?.map((it) => ({ value: it.item_code, label: `${it.item_code} — ${it.description}` })) || []}
                    placeholder="Select item"
                    searchable
                  />
                </div>
                <div style={{ width: 96 }}>
                  {idx === 0 && <Text size="xs" c="dimmed" mb={4}>Qty</Text>}
                  <NumberInput
                    min={1}
                    value={line.quantity}
                    onChange={(v) => updateLine(idx, "quantity", Number(v))}
                    hideControls
                  />
                </div>
                <div style={{ width: 112 }}>
                  {idx === 0 && <Text size="xs" c="dimmed" mb={4}>Unit Price</Text>}
                  <NumberInput
                    min={0}
                    step={0.01}
                    value={line.unit_price}
                    onChange={(v) => updateLine(idx, "unit_price", Number(v))}
                    hideControls
                  />
                </div>
                <ActionIcon variant="subtle" color="red" onClick={() => removeLine(idx)} disabled={newLines.length <= 1} size="lg" mb={4}>
                  <Trash2 size={16} />
                </ActionIcon>
              </Group>
            ))}
            <Button variant="default" size="compact-xs" onClick={addLine} leftSection={<Plus size={12} />} mt="xs">
              Add Line
            </Button>
          </Stack>

          <Group justify="flex-end" gap="sm" mt="md">
            <Button variant="default" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createPO.isPending}>
              {createPO.isPending ? "Creating…" : "Create PO"}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={receiveOpen} onClose={() => setReceiveOpen(false)} title="Receive Purchase Order" size="lg">
        <Stack gap="md" py="sm">
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Ordered</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Previously Received</Table.Th>
                <Table.Th style={{ textAlign: "right" }}>Receiving Now</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {expandedLines?.map((line) => {
                const recv = receiveLines.find((r) => r.id === line.id);
                return (
                  <Table.Tr key={line.id}>
                    <Table.Td>{line.item_code}</Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>{line.quantity}</Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>{line.received_quantity}</Table.Td>
                    <Table.Td style={{ textAlign: "right" }}>
                      <NumberInput
                        min={0}
                        max={line.quantity}
                        w={80}
                        ml="auto"
                        value={recv?.received_quantity ?? 0}
                        onChange={(val) => {
                          const v = Math.min(Number(val), line.quantity);
                          setReceiveLines((prev) => {
                            const exists = prev.find((r) => r.id === line.id);
                            if (exists) {
                              return prev.map((r) => r.id === line.id ? { ...r, received_quantity: v } : r);
                            }
                            return [...prev, { id: line.id, received_quantity: v }];
                          });
                        }}
                        hideControls
                      />
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
          <Group justify="flex-end" gap="sm" mt="md">
            <Button variant="default" onClick={() => setReceiveOpen(false)}>Cancel</Button>
            <Button onClick={handleReceive} disabled={receivePO.isPending}>
              {receivePO.isPending ? "Updating…" : "Confirm Receipt"}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={!!closeConfirmId} onClose={() => setCloseConfirmId(null)} title="Close Purchase Order?">
        <Stack gap="md">
          <Text>
            This will mark the PO as closed. No further receiving can be done after closing.
          </Text>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={() => setCloseConfirmId(null)}>Cancel</Button>
            <Button color="red" onClick={handleCloseConfirm} disabled={closePO.isPending}>
              {closePO.isPending ? "Closing…" : "Close PO"}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

function ExpandedPODetail({
  poId,
  onReceive,
}: {
  poId: string;
  onReceive: (lines: POLineItem[]) => void;
}) {
  const { data: lines, isLoading } = usePOLineItems(poId);

  if (isLoading) return <Skeleton height={80} />;
  if (!lines || lines.length === 0) return <Text c="dimmed">No line items.</Text>;

  return (
    <Stack gap="sm">
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Item Code</Table.Th>
            <Table.Th style={{ textAlign: "right" }}>Quantity</Table.Th>
            <Table.Th style={{ textAlign: "right" }}>Unit Price</Table.Th>
            <Table.Th style={{ textAlign: "right" }}>Received</Table.Th>
            <Table.Th style={{ textAlign: "right" }}>Subtotal</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {lines.map((line) => (
            <Table.Tr key={line.id}>
              <Table.Td>{line.item_code}</Table.Td>
              <Table.Td style={{ textAlign: "right" }}>{line.quantity}</Table.Td>
              <Table.Td style={{ textAlign: "right" }}>${Number(line.unit_price).toFixed(2)}</Table.Td>
              <Table.Td style={{ textAlign: "right" }}>
                <Text
                  c={
                    line.received_quantity >= line.quantity
                      ? "teal"
                      : line.received_quantity > 0
                      ? "yellow"
                      : "dimmed"
                  }
                  fw={line.received_quantity >= line.quantity ? 500 : 400}
                >
                  {line.received_quantity}
                </Text>
              </Table.Td>
              <Table.Td style={{ textAlign: "right" }}>
                ${(line.quantity * Number(line.unit_price)).toFixed(2)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Group justify="flex-end">
        <Button variant="default" size="xs" onClick={() => onReceive(lines)} leftSection={<PackageCheck size={12} />}>
          Receive Items
        </Button>
      </Group>
    </Stack>
  );
}