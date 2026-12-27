import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Alert, Anchor, Stack, Text } from "@mantine/core";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { stockFilterPath } from "@/components/dashboard/itemFilters";
import { useItemRows } from "@/components/dashboard/useItemRows";

/** Dismissed until the tab closes. Storage access throws in a browser that blocks it. */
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
  const { t } = useTranslation();
  const { rows, isLoading } = useItemRows();
  const [dismissed, setDismissed] = useState(readDismissed);
  const lowStockCount = rows.filter(({ status }) => status === "low").length;

  if (isLoading || dismissed || lowStockCount === 0) {
    return null;
  }

  return (
    <Alert
      color="yellow"
      mb="md"
      icon={<AlertTriangle size={20} />}
      withCloseButton
      closeButtonLabel={t("misc.dismissLowStock")}
      onClose={() => {
        rememberDismissed();
        setDismissed(true);
      }}
    >
      <Stack gap={4}>
        <Text fw={600} c="yellow.7">
          {t("misc.lowStockTitle", { count: lowStockCount })}
        </Text>
        <Text size="sm" c="yellow.7">
          <Anchor component={Link} to={stockFilterPath("low")} fw={600} c="yellow.8" underline="always">
            {t("misc.viewItems")}
          </Anchor>
        </Text>
      </Stack>
    </Alert>
  );
}
