import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScannedCheckoutItem } from "@/types/inventory";

interface ScannedItemsListProps {
  items: ScannedCheckoutItem[];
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
          className="flex items-center gap-2 rounded-lg border bg-card px-2.5 py-2 success-flash"
        >
          <div className="flex-1 min-w-0">
            <p className="truncate text-xs font-medium sm:text-sm">{item.description}</p>
            <p className="text-xs text-muted-foreground font-mono">{item.item_code}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Available: <strong>{item.amount}</strong>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-6.5 w-6.5"
              onClick={() => onUpdateQuantity(item.item_code, -1)}
              disabled={quantity <= 1}
              aria-label={`Decrease quantity for ${item.item_code}`}
            >
              <Minus className="h-3 w-3" />
            </Button>
            <span className="w-6 text-center text-xs font-bold sm:text-sm">{quantity}</span>
            <Button
              variant="outline"
              size="icon"
              className="h-6.5 w-6.5"
              onClick={() => onUpdateQuantity(item.item_code, 1)}
              disabled={quantity >= item.amount}
              aria-label={`Increase quantity for ${item.item_code}`}
            >
              <Plus className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6.5 w-6.5 text-destructive hover:text-destructive"
              onClick={() => onRemove(item.item_code)}
              aria-label={`Remove ${item.item_code} from checkout`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ))}

      <div className="flex items-center justify-between border-t pt-2">
        <span className="text-sm text-muted-foreground">Total items:</span>
        <span className="text-sm font-bold">
          {items.reduce((sum, { quantity }) => sum + quantity, 0)}
        </span>
      </div>
    </div>
  );
}
