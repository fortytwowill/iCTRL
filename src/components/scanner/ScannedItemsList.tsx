import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Item } from "@/types/inventory";

interface ScannedItemsListProps {
  items: { item: Item; quantity: number }[];
  onUpdateQuantity: (itemCode: string, delta: number) => void;
  onRemove: (itemCode: string) => void;
}

export function ScannedItemsList({
  items,
  onUpdateQuantity,
  onRemove,
}: ScannedItemsListProps) {
  if (items.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <p className="text-sm">No items scanned yet</p>
        <p className="text-xs mt-1">Scan item barcodes to add them</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map(({ item, quantity }) => (
        <div
          key={item.item_code}
          className="flex items-center gap-3 rounded-lg border bg-card p-3 success-flash"
        >
          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm truncate">{item.description}</p>
            <p className="text-xs text-muted-foreground">{item.item_code}</p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => onUpdateQuantity(item.item_code, -1)}
              disabled={quantity <= 1}
            >
              <Minus className="h-3 w-3" />
            </Button>
            <span className="w-8 text-center font-bold">{quantity}</span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => onUpdateQuantity(item.item_code, 1)}
              disabled={quantity >= item.amount}
            >
              <Plus className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive"
              onClick={() => onRemove(item.item_code)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}

      <div className="flex justify-between items-center pt-2 border-t">
        <span className="text-sm text-muted-foreground">Total items:</span>
        <span className="font-bold">
          {items.reduce((sum, { quantity }) => sum + quantity, 0)}
        </span>
      </div>
    </div>
  );
}
