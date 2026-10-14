import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Trash2, Search, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { toast } from "sonner";
import type { Item, ItemBundle } from "@/types/inventory";

// ponytail: inline queries instead of separate hook file — Phase3Hooks sibling owns hooks;
// this page is self-contained so it renders even if hooks aren't merged yet.
// Upgrade: replace with useBundles/useCreateBundle when hooks land.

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

  // Group bundles by parent item for display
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
      toast.success("Bundle created");
      resetForm();
      setDialogOpen(false);
    },
    onError: (error) => toast.error(`Failed to create bundle: ${error.message}`),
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
      toast.error("Select a parent item");
      return;
    }

    const validComponents = components.filter((c) => c.component_item_code && c.quantity_required > 0);
    if (validComponents.length === 0) {
      toast.error("Add at least one component with quantity > 0");
      return;
    }

    // Validate component availability
    const unavailable: string[] = [];
    for (const comp of validComponents) {
      const item = itemsByCode.get(comp.component_item_code);
      if (!item) {
        unavailable.push(comp.component_item_code);
      }
    }
    if (unavailable.length > 0) {
      toast.error(`Unknown items: ${unavailable.join(", ")}`);
      return;
    }

    // Prevent parent referencing itself
    const selfRef = validComponents.find((c) => c.component_item_code === selectedParent);
    if (selfRef) {
      toast.error("A bundle cannot contain itself as a component");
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
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Package className="h-6 w-6 text-emerald-600" />
            Item Bundles
          </h1>
          <p className="text-muted-foreground mt-1">
            Define kit/bundle compositions linking parent items to their components
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="bg-emerald-600 hover:bg-emerald-700">
              <Plus className="mr-2 h-4 w-4" />
              Add Bundle
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Create Bundle</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Parent Item</Label>
                <Select value={selectedParent} onValueChange={setSelectedParent}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select the bundle/kit item" />
                  </SelectTrigger>
                  <SelectContent>
                    {items?.map((item) => (
                      <SelectItem key={item.item_code} value={item.item_code}>
                        {item.item_code} — {item.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Components</Label>
                  <Button variant="outline" size="sm" onClick={addComponentRow} type="button">
                    <Plus className="mr-1 h-3 w-3" />
                    Add Row
                  </Button>
                </div>

                {components.map((comp, idx) => (
                  <div key={idx} className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      {idx === 0 && <Label className="text-xs text-muted-foreground">Item</Label>}
                      <Select
                        value={comp.component_item_code}
                        onValueChange={(v) => updateComponent(idx, "component_item_code", v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Component item" />
                        </SelectTrigger>
                        <SelectContent>
                          {items
                            ?.filter((i) => i.item_code !== selectedParent)
                            .map((item) => (
                              <SelectItem key={item.item_code} value={item.item_code}>
                                {item.item_code} — {item.description} (Qty: {item.amount})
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
                        value={comp.quantity_required}
                        onChange={(e) =>
                          updateComponent(idx, "quantity_required", Math.max(1, parseInt(e.target.value) || 1))
                        }
                      />
                    </div>
                    {components.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeComponentRow(idx)}
                        type="button"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <Button
                className="w-full bg-emerald-600 hover:bg-emerald-700"
                onClick={validateAndSubmit}
                disabled={createBundleMutation.isPending}
              >
                {createBundleMutation.isPending ? "Creating…" : "Create Bundle"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search bundles…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Bundles Table grouped by parent */}
      {groupedBundles.size === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Package className="mx-auto mb-3 h-10 w-10 opacity-40" />
            No bundles defined yet. Create one to link parent items with their components.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {Array.from(groupedBundles.entries()).map(([parentCode, rows]) => {
            const parentItem = itemsByCode.get(parentCode);
            return (
              <Card key={parentCode}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Package className="h-4 w-4 text-emerald-600" />
                    {parentCode}
                    {parentItem && (
                      <span className="font-normal text-muted-foreground">— {parentItem.description}</span>
                    )}
                    <Badge variant="secondary">{rows.length} component{rows.length !== 1 ? "s" : ""}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-6">Component</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Qty Required</TableHead>
                        <TableHead className="text-right">Available</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((row) => {
                        const compItem = itemsByCode.get(row.component_item_code);
                        const available = compItem?.amount ?? 0;
                        const sufficient = available >= row.quantity_required;
                        return (
                          <TableRow key={row.id}>
                            <TableCell className="pl-6 font-medium">{row.component_item_code}</TableCell>
                            <TableCell className="text-muted-foreground">
                              {compItem?.description ?? "Unknown item"}
                            </TableCell>
                            <TableCell className="text-right">{row.quantity_required}</TableCell>
                            <TableCell className="text-right">{available}</TableCell>
                            <TableCell>
                              {sufficient ? (
                                <Badge variant="secondary" className="bg-emerald-100 text-emerald-800">
                                  Sufficient
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="gap-1">
                                  <AlertTriangle className="h-3 w-3" />
                                  Short
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}