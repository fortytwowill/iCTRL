import { useState } from "react";
import { Plus, Hash, Box, AlertTriangle } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { SerialNumber, BatchLot } from "@/types/inventory";

// --- Inline hooks (ponytail: no separate hook file yet, add when reuse needed) ---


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
      toast.success("Serial number created");
    },
    onError: (e: Error) => toast.error(e.message),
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
      toast.success("Status updated");
    },
    onError: (e: Error) => toast.error(e.message),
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
      toast.success("Batch lot created");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// --- Sub-components ---

const STATUS_COLORS: Record<SerialNumber["status"], string> = {
  available: "bg-emerald-100 text-emerald-800",
  sold: "bg-slate-100 text-slate-800",
  returned: "bg-amber-100 text-amber-800",
  defective: "bg-red-100 text-red-800",
};

function CreateSerialDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [itemCode, setItemCode] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const create = useCreateSerial();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !serialNumber.trim()) {
      toast.error("Item code and serial number are required");
      return;
    }
    create.mutate({ item_code: itemCode.trim(), serial_number: serialNumber.trim() }, {
      onSuccess: () => { setItemCode(""); setSerialNumber(""); onOpenChange(false); },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add Serial Number</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="serial-item-code">Item Code</Label>
            <Input id="serial-item-code" value={itemCode} onChange={e => setItemCode(e.target.value)} placeholder="e.g. WDG-001" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="serial-number">Serial Number</Label>
            <Input id="serial-number" value={serialNumber} onChange={e => setSerialNumber(e.target.value)} placeholder="e.g. SN-2026-0001" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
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
      toast.error("Item code, lot number, and quantity are required");
      return;
    }
    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
      toast.error("Quantity must be a positive number");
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add Batch Lot</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="batch-item-code">Item Code</Label>
            <Input id="batch-item-code" value={itemCode} onChange={e => setItemCode(e.target.value)} placeholder="e.g. WDG-001" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lot-number">Lot Number</Label>
            <Input id="lot-number" value={lotNumber} onChange={e => setLotNumber(e.target.value)} placeholder="e.g. LOT-2026-A" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="batch-qty">Quantity</Label>
            <Input id="batch-qty" type="number" min="1" value={quantity} onChange={e => setQuantity(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="expiry-date">Expiry Date (optional)</Label>
            <Input id="expiry-date" type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// --- Main Page ---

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
    <div className="space-y-6">
      <Tabs defaultValue="serials">
        <TabsList>
          <TabsTrigger value="serials"><Hash className="w-4 h-4 mr-2" />Serial Numbers</TabsTrigger>
          <TabsTrigger value="batches"><Box className="w-4 h-4 mr-2" />Batch Lots</TabsTrigger>
        </TabsList>

        {/* Serial Numbers Tab */}
        <TabsContent value="serials">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Serial Numbers</CardTitle>
              <Button onClick={() => setSerialDialogOpen(true)}><Plus className="w-4 h-4 mr-2" />Add Serial</Button>
            </CardHeader>
            <CardContent>
              {serials.isLoading ? (
                <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : !serials.data?.length ? (
                <p className="text-muted-foreground py-8 text-center">No serial numbers recorded.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Serial Number</TableHead>
                      <TableHead>Item Code</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {serials.data.map(s => (
                      <TableRow key={s.id}>
                        <TableCell className="font-mono">{s.serial_number}</TableCell>
                        <TableCell>{s.item_code}</TableCell>
                        <TableCell>
                          <Badge className={STATUS_COLORS[s.status]}>{s.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Select
                            value={s.status}
                            onValueChange={(v) => updateStatus.mutate({ id: s.id, status: v as SerialNumber["status"] })}
                          >
                            <SelectTrigger className="w-32 ml-auto"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="available">Available</SelectItem>
                              <SelectItem value="sold">Sold</SelectItem>
                              <SelectItem value="returned">Returned</SelectItem>
                              <SelectItem value="defective">Defective</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Batch Lots Tab */}
        <TabsContent value="batches">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Batch Lots</CardTitle>
              <Button onClick={() => setBatchDialogOpen(true)}><Plus className="w-4 h-4 mr-2" />Add Batch</Button>
            </CardHeader>
            <CardContent>
              {batches.isLoading ? (
                <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : !batches.data?.length ? (
                <p className="text-muted-foreground py-8 text-center">No batch lots recorded.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lot Number</TableHead>
                      <TableHead>Item Code</TableHead>
                      <TableHead>Quantity</TableHead>
                      <TableHead>Expiry Date</TableHead>
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batches.data.map(b => {
                      const expired = isExpired(b.expiry_date);
                      return (
                        <TableRow key={b.id} className={expired ? "bg-red-50" : ""}>
                          <TableCell className="font-mono">{b.lot_number}</TableCell>
                          <TableCell>{b.item_code}</TableCell>
                          <TableCell>{b.quantity}</TableCell>
                          <TableCell>{b.expiry_date ?? "—"}</TableCell>
                          <TableCell className="text-right">
                            {expired && (
                              <Badge variant="destructive"><AlertTriangle className="w-3 h-3 mr-1" />Expired</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <CreateSerialDialog open={serialDialogOpen} onOpenChange={setSerialDialogOpen} />
      <CreateBatchDialog open={batchDialogOpen} onOpenChange={setBatchDialogOpen} />
    </div>
  );
}