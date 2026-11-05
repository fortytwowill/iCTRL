import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Alert, Anchor, Stack, Text } from "@mantine/core";
import { Link } from "react-router-dom";
import { useItems, useABCThresholds } from "@/hooks/useInventory";
import {
  isLowStock,
  DEFAULT_ABC_THRESHOLDS,
  type ABCThresholds,
  type Item,
} from "@/types/inventory";

/**
 * Low stock is derived from inventory the app already loads, not from a
 * dedicated alerts endpoint: this component previously imported
 * useLowStockAlerts and useDismissAlert, neither of which exists, and the API
 * has no alerts resource to back them.
 *
 * isLowStock is the same predicate the dashboard stat tiles and the stock
 * filter use, so the banner can never disagree with the table underneath it.
 * Dismissal is deliberately local and per-session: without a server resource
 * there is nowhere to record it, and silently forgetting a dismissal is far
 * better than pretending it persisted.
 */
export function LowStockBanner() {
  const { data: items, isLoading } = useItems();
  const { data: thresholds } = useABCThresholds();
  const [dismissed, setDismissed] = useState(false);

  const activeThresholds = thresholds ?? DEFAULT_ABC_THRESHOLDS;

  const lowStockCount = useMemo(() => {
    if (!items) return 0;
    // Items at zero are out of stock, not low: the dashboard counts them
    // separately and lumping them together would overstate this banner.
    return (items as Item[]).filter(
      (item) => item.amount > 0 && isLowStock(item, activeThresholds),
    ).length;
  }, [items, activeThresholds]);

  if (isLoading || dismissed || lowStockCount === 0) {
    return null;
  }

  return (
    <Alert
      color="yellow"
      mb="md"
      icon={<AlertTriangle size={20} />}
      withCloseButton
      closeButtonLabel="Dismiss low stock warning"
      onClose={() => setDismissed(true)}
    >
      <Stack gap={4}>
        <Text fw={600} c="yellow.7">
          {lowStockCount} item{lowStockCount > 1 ? "s" : ""} low on stock
        </Text>
        <Text size="sm" c="yellow.7">
          Review and restock to avoid disruptions.{" "}
          <Anchor
            component={Link}
            to="/manage?filter=low_stock"
            fw={600}
            c="yellow.8"
            underline="always"
          >
            View items
          </Anchor>
        </Text>
      </Stack>
    </Alert>
  );
}
