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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useVendors, useItems } from "@/hooks/useInventory";
import type { PurchaseOrder, POLineItem, Vendor, Item } from "@/types/inventory";
import { toast } from "sonner";

// ponytail: inline hooks instead of separate hook file — PO queries are simple enough
// and this avoids a new file + cross-file coordination for Phase 2. Upgrade to useInventory.ts if reused elsewhere.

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
      // Generate PO number: PO-YYYYMMDD-XXXX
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
      toast.success("Purchase order created");
    },
    onError: (err: Error) => toast.error(err.message),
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
      // Check if all items fully received → auto-mark as received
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
      toast.success("Received quantities updated");
    },
    onError: (err: Error) => toast.error(err.message),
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
      toast.success("Purchase order closed");
    },
    onError: (err: Error) => toast.error(err.message),
  });
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  sent: "bg-blue-100 text-blue-700",
  received: "bg-emerald-100 text-emerald-700",
  closed: "bg-zinc-200 text-zinc-600",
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

  // --- Create PO state ---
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
    if (!newVendorId) { toast.error("Select a vendor"); return; }
    const validLines = newLines.filter((l) => l.item_code && l.quantity > 0);
    if (validLines.length === 0) { toast.error("Add at least one line item"); return; }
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

  // --- Receive PO state ---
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

  // --- Close PO ---
  const closePO = useClosePO();
  const handleCloseConfirm = () => {
    if (!closeConfirmId) return;
    closePO.mutate(closeConfirmId, { onSuccess: () => setCloseConfirmId(null) });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Purchase Orders</h1>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Create PO
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            All Purchase Orders
          </CardTitle>
          <div className="mt-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by PO number, vendor, or status…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : filteredPOs.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center">
              No purchase orders found.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>PO Number</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Order Date</TableHead>
                  <TableHead className="text-right">Total Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPOs.map((po) => (
                  <>
                    <TableRow
                      key={po.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() =>
                        setExpandedPoId(expandedPoId === po.id ? null : po.id)
                      }
                    >
                      <TableCell>
                        {expandedPoId === po.id ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{po.po_number}</TableCell>
                      <TableCell>{po.vendors?.name ?? "—"}</TableCell>
                      <TableCell>
                        <Badge className={STATUS_COLORS[po.status] ?? ""}>
                          {po.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{po.order_date}</TableCell>
                      <TableCell className="text-right">
                        ${Number(po.total_amount).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          {(po.status === "draft" || po.status === "sent") && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                // Load lines then open receive dialog
                                setExpandedPoId(po.id);
                              }}
                            >
                              <PackageCheck className="mr-1 h-3 w-3" />
                              Receive
                            </Button>
                          )}
                          {po.status !== "closed" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setCloseConfirmId(po.id)}
                            >
                              <XCircle className="mr-1 h-3 w-3" />
                              Close
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {expandedPoId === po.id && (
                      <TableRow key={`${po.id}-detail`}>
                        <TableCell colSpan={7} className="bg-muted/30 p-4">
                          <ExpandedPODetail
                            poId={po.id}
                            onReceive={(lines) => openReceiveDialog(po.id, lines)}
                          />
                        </TableCell>
                      </TableRow>
                    )}
                  </>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create PO Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Purchase Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Vendor</Label>
                <Select value={newVendorId} onValueChange={setNewVendorId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {vendors?.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Order Date</Label>
                <Input
                  type="date"
                  value={newOrderDate}
                  onChange={(e) => setNewOrderDate(e.target.value)}
                />
              </div>
              <div className="space-y-2 col-span-2">
                <Label>Expected Delivery (optional)</Label>
                <Input
                  type="date"
                  value={newExpectedDelivery}
                  onChange={(e) => setNewExpectedDelivery(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Line Items</Label>
              <div className="space-y-2">
                {newLines.map((line, idx) => (
                  <div key={idx} className="flex gap-2 items-end">
                    <div className="flex-1 space-y-1">
                      {idx === 0 && <Label className="text-xs text-muted-foreground">Item</Label>}
                      <Select
                        value={line.item_code}
                        onValueChange={(v) => updateLine(idx, "item_code", v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select item" />
                        </SelectTrigger>
                        <SelectContent>
                          {items?.map((it) => (
                            <SelectItem key={it.item_code} value={it.item_code}>
                              {it.item_code} — {it.description}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="w-24 space-y-1">
                      {idx === 0 && <Label className="text-xs text-muted-foreground">Qty</Label>}
                      <Input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, "quantity", Number(e.target.value))}
                      />
                    </div>
                    <div className="w-28 space-y-1">
                      {idx === 0 && <Label className="text-xs text-muted-foreground">Unit Price</Label>}
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        value={line.unit_price}
                        onChange={(e) => updateLine(idx, "unit_price", Number(e.target.value))}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeLine(idx)}
                      disabled={newLines.length <= 1}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button variant="outline" size="sm" onClick={addLine} className="mt-2">
                <Plus className="mr-1 h-3 w-3" />
                Add Line
              </Button>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={createPO.isPending}>
                {createPO.isPending ? "Creating…" : "Create PO"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Receive PO Dialog */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Receive Purchase Order</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Ordered</TableHead>
                  <TableHead className="text-right">Previously Received</TableHead>
                  <TableHead className="text-right">Receiving Now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expandedLines?.map((line, idx) => {
                  const recv = receiveLines.find((r) => r.id === line.id);
                  return (
                    <TableRow key={line.id}>
                      <TableCell>{line.item_code}</TableCell>
                      <TableCell className="text-right">{line.quantity}</TableCell>
                      <TableCell className="text-right">{line.received_quantity}</TableCell>
                      <TableCell className="text-right">
                        <Input
                          type="number"
                          min={0}
                          max={line.quantity}
                          className="w-20 ml-auto text-right"
                          value={recv?.received_quantity ?? 0}
                          onChange={(e) => {
                            const val = Math.min(Number(e.target.value), line.quantity);
                            setReceiveLines((prev) => {
                              const exists = prev.find((r) => r.id === line.id);
                              if (exists) {
                                return prev.map((r) =>
                                  r.id === line.id ? { ...r, received_quantity: val } : r
                                );
                              }
                              return [...prev, { id: line.id, received_quantity: val }];
                            });
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setReceiveOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleReceive} disabled={receivePO.isPending}>
                {receivePO.isPending ? "Updating…" : "Confirm Receipt"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Close Confirmation */}
      <AlertDialog open={!!closeConfirmId} onOpenChange={(open) => !open && setCloseConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close Purchase Order?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the PO as closed. No further receiving can be done after closing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleCloseConfirm} disabled={closePO.isPending}>
              {closePO.isPending ? "Closing…" : "Close PO"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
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

  if (isLoading) return <Skeleton className="h-20 w-full" />;
  if (!lines || lines.length === 0) return <p className="text-muted-foreground">No line items.</p>;

  return (
    <div className="space-y-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item Code</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead className="text-right">Unit Price</TableHead>
            <TableHead className="text-right">Received</TableHead>
            <TableHead className="text-right">Subtotal</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.id}>
              <TableCell>{line.item_code}</TableCell>
              <TableCell className="text-right">{line.quantity}</TableCell>
              <TableCell className="text-right">${Number(line.unit_price).toFixed(2)}</TableCell>
              <TableCell className="text-right">
                <span
                  className={
                    line.received_quantity >= line.quantity
                      ? "text-emerald-600 font-medium"
                      : line.received_quantity > 0
                      ? "text-amber-600"
                      : "text-muted-foreground"
                  }
                >
                  {line.received_quantity}
                </span>
              </TableCell>
              <TableCell className="text-right">
                ${(line.quantity * Number(line.unit_price)).toFixed(2)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onReceive(lines)}
        >
          <PackageCheck className="mr-1 h-3 w-3" />
          Receive Items
        </Button>
      </div>
    </div>
  );
}