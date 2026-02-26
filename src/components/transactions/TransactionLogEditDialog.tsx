import { useEffect, useMemo, useState } from "react";
import { Save } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TransactionLog } from "@/types/inventory";
import { useCategories, useItems, useProjects, useUpdateTransactionLog } from "@/hooks/useInventory";

type TransactionType = "checkout" | "restock";
type EditEntryType = "added_item" | "restock" | "checkout" | "return";

interface TransactionLogEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: TransactionLog | null;
  projectLabel?: string;
}

function toLocalDateTimeInput(value: string): string {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function TransactionLogEditDialog({
  open,
  onOpenChange,
  log,
  projectLabel,
}: TransactionLogEditDialogProps) {
  const { data: items } = useItems();
  const { data: projects } = useProjects();
  const { data: categories } = useCategories();
  const updateTransactionLog = useUpdateTransactionLog();

  const [itemCode, setItemCode] = useState("");
  const [projectId, setProjectId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [transactionType, setTransactionType] = useState<TransactionType>("checkout");
  const [entryType, setEntryType] = useState<EditEntryType>("checkout");
  const [createdAtLocal, setCreatedAtLocal] = useState("");
  const [itemCategory, setItemCategory] = useState("");

  useEffect(() => {
    if (!log || !open) return;
    const initialTransactionType = (log.transaction_type || "checkout") as TransactionType;
    const initialEntryType =
      (log.entry_type as EditEntryType | null) ||
      (initialTransactionType === "checkout" ? "checkout" : "restock");

    setItemCode(log.item_code);
    setProjectId(log.project_id || "");
    setQuantity(log.quantity || 1);
    setTransactionType(initialTransactionType);
    setEntryType(initialEntryType);
    setCreatedAtLocal(toLocalDateTimeInput(log.created_at));
    setItemCategory(log.items?.category || "");
  }, [log, open]);

  useEffect(() => {
    if (transactionType === "checkout") {
      setEntryType("checkout");
      return;
    }
    if (entryType === "checkout") {
      setEntryType("restock");
    }
  }, [transactionType, entryType]);

  const selectedItem = useMemo(
    () => items?.find((item) => item.item_code === itemCode),
    [items, itemCode]
  );

  useEffect(() => {
    if (!selectedItem) return;
    setItemCategory(selectedItem.category || "");
  }, [selectedItem]);

  if (!log) return null;

  const isProjectRequired = entryType === "checkout" || entryType === "return";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (quantity <= 0) return;
    if (isProjectRequired && !projectId) return;

    await updateTransactionLog.mutateAsync({
      logId: log.id,
      itemCode,
      projectId: projectId || null,
      quantity,
      transactionType,
      entryType,
      createdAt: createdAtLocal ? new Date(createdAtLocal).toISOString() : null,
      itemCategory: itemCategory.trim() || null,
    });

    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit Transaction Log</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-border/60 bg-secondary/20 p-3 space-y-1">
            <p className="text-xs text-muted-foreground">Transaction ID</p>
            <p className="font-mono text-sm break-all">{log.id}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-item">Item</Label>
              <Select value={itemCode} onValueChange={setItemCode}>
                <SelectTrigger id="edit-item">
                  <SelectValue placeholder="Select item" />
                </SelectTrigger>
                <SelectContent>
                  {(items || []).map((item) => (
                    <SelectItem key={item.item_code} value={item.item_code}>
                      {item.item_code} - {item.description}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-category">Category</Label>
              <Input
                id="edit-category"
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value)}
                list="category-options"
                placeholder="Category"
              />
              <datalist id="category-options">
                {(categories || []).map((category) => (
                  <option key={category.id} value={category.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-type">Transaction Type</Label>
              <Select
                value={transactionType}
                onValueChange={(value) => setTransactionType(value as TransactionType)}
              >
                <SelectTrigger id="edit-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="checkout">checkout</SelectItem>
                  <SelectItem value="restock">restock</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-entry-type">Entry Type</Label>
              <Select
                value={entryType}
                onValueChange={(value) => setEntryType(value as EditEntryType)}
                disabled={transactionType === "checkout"}
              >
                <SelectTrigger id="edit-entry-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {transactionType === "checkout" ? (
                    <SelectItem value="checkout">checkout</SelectItem>
                  ) : (
                    <>
                      <SelectItem value="added_item">added_item</SelectItem>
                      <SelectItem value="restock">restock</SelectItem>
                      <SelectItem value="return">return</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-project">{projectLabel || "Project"}</Label>
              <Select value={projectId || "__none__"} onValueChange={(value) => setProjectId(value === "__none__" ? "" : value)}>
                <SelectTrigger id="edit-project">
                  <SelectValue placeholder={`Select ${(projectLabel || "project").toLowerCase()}`} />
                </SelectTrigger>
                <SelectContent>
                  {!isProjectRequired && (
                    <SelectItem value="__none__">No {(projectLabel || "project").toLowerCase()}</SelectItem>
                  )}
                  {(projects || []).map((project) => (
                    <SelectItem key={project.project_id} value={project.project_id}>
                      {project.project_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-qty">Quantity</Label>
              <Input
                id="edit-qty"
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-created-at">Transaction Date / Time</Label>
            <Input
              id="edit-created-at"
              type="datetime-local"
              value={createdAtLocal}
              onChange={(e) => setCreatedAtLocal(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateTransactionLog.isPending || !itemCode || (isProjectRequired && !projectId)}>
              <Save className="h-4 w-4 mr-2" />
              {updateTransactionLog.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
