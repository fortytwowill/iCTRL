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
 * better than pretending it persisted. It is held in sessionStorage so that
 * "per-session" survives a reload, which component state did not.
 */

/**
 * The dashboard, with its stock filter set from the URL. This link used to
 * point at /manage?filter=low_stock: /manage renders organisation settings,
 * which reads no filter parameter and lists no items, so the banner's only
 * call to action showed the user nothing.
 *
 * The literal mirrors STOCK_FILTER_PARAM in src/pages/Dashboard.tsx, which
 * imports this component and so cannot be imported back from it.
 */
const LOW_STOCK_DASHBOARD_PATH = "/?stock=low";

/**
 * Where the per-session dismissal is kept. It was component state, so it did
 * not even survive a page reload, and the banner came back on every refresh.
 * sessionStorage is what "per-session" already claimed to mean: gone when the
 * tab closes, honoured until then. Access is guarded because a browser with
 * storage blocked throws on the property itself.
 */
const DISMISSED_SESSION_KEY = "low_stock_banner_dismissed";

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISSED_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISSED_SESSION_KEY, "1");
  } catch {
    // A dismissal that cannot be stored is still honoured for this render.
  }
}

export function LowStockBanner() {
  const { data: items, isLoading } = useItems();
  const { data: thresholds } = useABCThresholds();
  const [dismissed, setDismissed] = useState(readDismissed);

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
      onClose={() => {
        rememberDismissed();
        setDismissed(true);
      }}
    >
      <Stack gap={4}>
        <Text fw={600} c="yellow.7">
          {lowStockCount} item{lowStockCount > 1 ? "s" : ""} low on stock
        </Text>
        <Text size="sm" c="yellow.7">
          Review and restock to avoid disruptions.{" "}
          <Anchor
            component={Link}
            to={LOW_STOCK_DASHBOARD_PATH}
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
