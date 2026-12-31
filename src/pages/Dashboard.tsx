import { exportDashboardInventoryToCsv } from "@/lib/exportCsv";
import { useRef, useState } from "react";
import { Button, Card, Flex, Group, Stack, Text, Title } from "@mantine/core";
import { CheckSquare, Download, LayoutGrid, List, Printer } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { AIAssistant } from "@/components/AIAssistant";
import { EmptyState } from "@/components/common/EmptyState";
import { PageNavigation, PageSizeSelector } from "@/components/common/ListPaginationControls";
import { LoadError } from "@/components/common/LoadError";
import { usePagination } from "@/components/common/usePagination";
import { AskAICard } from "@/components/dashboard/AskAICard";
import { ItemFilterBar } from "@/components/dashboard/ItemFilterBar";
import {
  NO_ITEM_FILTERS,
  SEARCH_FILTER_PARAM,
  STOCK_FILTER_PARAM,
  filterRows,
  hasActiveItemFilters,
  stockFilterFromUrl,
  stockFilterValue,
  type ItemFilterState,
} from "@/components/dashboard/itemFilters";
import { ItemGrid } from "@/components/dashboard/ItemGrid";
import { ItemTable } from "@/components/dashboard/ItemTable";
import { LowStockBanner } from "@/components/dashboard/LowStockBanner";
import { QRCodeDialog } from "@/components/dashboard/QRCodeDialog";
import { StatTiles } from "@/components/dashboard/StatTiles";
import { useItemRows } from "@/components/dashboard/useItemRows";
import { labelSheetHtml } from "@/components/labels/labelSheet";
import { printHtml } from "@/components/labels/printHtml";
import surfaces from "@/components/ui/surfaces.module.css";
import { useAuth } from "@/contexts/AuthContext";
import { useCategories } from "@/hooks/useInventory";
import { useLocations } from "@/hooks/useLocations";
import { PREDEFINED_FORMATS } from "@/lib/labels";
import { notifyError } from "@/lib/notify";
import { itemQrText } from "@/lib/qrParser";
import type { Item } from "@/types/inventory";

export default function Dashboard() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const { rows, thresholds, isLoading, queries } = useItemRows();
  const categoriesQuery = useCategories();
  const locationsQuery = useLocations();

  const [searchParams, setSearchParams] = useSearchParams();
  const [localFilters, setLocalFilters] = useState<ItemFilterState>(() => ({
    ...NO_ITEM_FILTERS,
    search: searchParams.get(SEARCH_FILTER_PARAM) ?? "",
  }));
  const filters: ItemFilterState = {
    ...localFilters,
    stock: stockFilterFromUrl(searchParams.get(STOCK_FILTER_PARAM)),
  };
  const changeFilters = ({ stock, search, ...local }: Partial<ItemFilterState>) => {
    setLocalFilters((current) => ({
      ...current,
      ...local,
      ...(search !== undefined ? { search } : {}),
    }));
    if (stock === undefined && search === undefined) return;
    const next = new URLSearchParams(searchParams);
    let changed = false;
    if (stock !== undefined && stock !== filters.stock) {
      if (stock) next.set(STOCK_FILTER_PARAM, stockFilterValue(stock));
      else next.delete(STOCK_FILTER_PARAM);
      changed = true;
    }
    if (search !== undefined) {
      if (search) next.set(SEARCH_FILTER_PARAM, search);
      else next.delete(SEARCH_FILTER_PARAM);
      changed = true;
    }
    if (!changed) return;
    // Changing a filter must not leave a step in the back stack.
    setSearchParams(next, { replace: true });
  };

  const [viewMode, setViewMode] = useState<"table" | "grid">(() =>
    window.matchMedia("(max-width: 48em)").matches ? "grid" : "table",
  );
  const [qrItem, setQrItem] = useState<Item>();
  const [qrOpened, setQrOpened] = useState(false);
  const [selectedCodes, setSelectedCodes] = useState<ReadonlySet<string> | null>(null);
  const qrCanvases = useRef(new Map<string, HTMLCanvasElement>());

  const filteredRows = filterRows(rows, filters, t);
  const filtersActive = hasActiveItemFilters(filters);
  const { pageItems, sizeProps, navigationProps } = usePagination(filteredRows, JSON.stringify(filters));
  const selectedItems = selectedCodes
    ? rows.filter(({ item }) => selectedCodes.has(item.item_code)).map(({ item }) => item)
    : [];

  const toggleSelected = (codes: readonly string[], selected: boolean) =>
    setSelectedCodes((current) => {
      const next = new Set(current);
      for (const code of codes) {
        if (selected) next.add(code);
        else next.delete(code);
      }
      return next;
    });

  const showQr = (item: Item) => {
    setQrItem(item);
    setQrOpened(true);
  };

  const handleExport = () => {
    exportDashboardInventoryToCsv(
      filteredRows.map(({ item }) => item),
      thresholds,
    );
  };

  const handlePrintLabels = () => {
    const labels = selectedItems.flatMap((item) => {
      const canvas = qrCanvases.current.get(item.item_code);
      if (!canvas) return [];
      return [{ code: item.item_code, description: item.description, qrImage: canvas.toDataURL("image/png") }];
    });
    if (labels.length === 0) {
      notifyError(t("dashboard.qrStillRendering"));
      return;
    }
    printHtml(
      labelSheetHtml(t("dashboard.printQrCodesDoc"), labels, profile?.labelFormat ?? PREDEFINED_FORMATS[0]),
    );
  };

  const title = (
    <Title order={1} size="h2">
      {t("dashboard.title")}
    </Title>
  );

  // A failed load must not fall through to zero counts and "No items in inventory".
  const failedQueries = [...queries, categoriesQuery, locationsQuery].filter((query) => query.isError);
  if (failedQueries.length > 0) {
    return (
      <Stack gap="lg">
        {title}
        <LoadError
          message={t("dashboard.loadFailed")}
          onRetry={() => Promise.all(failedQueries.map((query) => query.refetch()))}
        />
      </Stack>
    );
  }

  const ItemList = viewMode === "table" ? ItemTable : ItemGrid;

  return (
    <Stack gap="lg">
      <AskAICard />

      <Flex
        direction={{ base: "column", sm: "row" }}
        justify="space-between"
        align={{ base: "stretch", sm: "center" }}
        gap="sm"
      >
        {title}
        <Group wrap="wrap" gap="xs">
          <Button
            onClick={() => setSelectedCodes((current) => (current ? null : new Set()))}
            variant={selectedCodes ? "light" : "default"}
            leftSection={<CheckSquare size={16} />}
          >
            {selectedCodes ? t("dashboard.exitSelection") : t("dashboard.bulkQrPrint")}
          </Button>
          {selectedItems.length > 0 && (
            <Button onClick={handlePrintLabels} leftSection={<Printer size={16} />}>
              {t("dashboard.printQrCodes", { count: selectedItems.length })}
            </Button>
          )}
          <Button
            onClick={handleExport}
            variant="default"
            leftSection={<Download size={16} />}
          >
            {t("dashboard.exportBtn")}
          </Button>
          <Button component={Link} to="/locations" variant="default">
            {t("nav.locations")}
          </Button>
          <AIAssistant />
        </Group>
      </Flex>

      <LowStockBanner />
      <StatTiles rows={rows} isLoading={isLoading} />

      <ItemFilterBar
        filters={filters}
        onChange={changeFilters}
        categories={categoriesQuery.data ?? []}
        locations={locationsQuery.data ?? []}
      >
        <Group gap={0}>
          <Button
            variant={viewMode === "table" ? "light" : "default"}
            size="compact-sm"
            onClick={() => setViewMode("table")}
            aria-label={t("dashboard.tableView")}
            aria-pressed={viewMode === "table"}
            style={{ borderRadius: "var(--mantine-radius-sm) 0 0 var(--mantine-radius-sm)" }}
          >
            <List size={16} />
          </Button>
          <Button
            variant={viewMode === "grid" ? "light" : "default"}
            size="compact-sm"
            onClick={() => setViewMode("grid")}
            aria-label={t("dashboard.gridView")}
            aria-pressed={viewMode === "grid"}
            style={{ borderRadius: "0 var(--mantine-radius-sm) var(--mantine-radius-sm) 0" }}
          >
            <LayoutGrid size={16} />
          </Button>
        </Group>
      </ItemFilterBar>

      {(!isLoading || selectedCodes) && (
        <Flex
          direction={{ base: "column", sm: "row" }}
          justify="space-between"
          align={{ base: "stretch", sm: "flex-start" }}
          gap="sm"
        >
          <Stack gap={2}>
            {!isLoading && (
              <Text fz="sm" c="dimmed">
                {t("dashboard.showing", { shown: filteredRows.length, total: rows.length })}
              </Text>
            )}
            {selectedCodes && (
              <Text fz="sm" c="dimmed">
                {t("dashboard.selectedForBulk", { count: selectedItems.length })}
              </Text>
            )}
          </Stack>
          {!isLoading && <PageSizeSelector {...sizeProps} justify="flex-end" />}
        </Flex>
      )}

      {!isLoading && filteredRows.length === 0 ? (
        <Card withBorder padding="md" radius="md" ta="center">
          <EmptyState
            message={filtersActive ? t("dashboard.noItemsMatch") : t("dashboard.noItemsInInventory")}
            action={
              filtersActive ? (
                <Button variant="default" onClick={() => changeFilters(NO_ITEM_FILTERS)}>
                  {t("dashboard.clearFilters")}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <ItemList
          rows={pageItems}
          thresholds={thresholds}
          isLoading={isLoading}
          selection={selectedCodes && { codes: selectedCodes, toggle: toggleSelected }}
          onShowQr={showQr}
        />
      )}

      {!isLoading && <PageNavigation {...navigationProps} itemLabel={t("dashboard.itemsLabel")} />}

      <QRCodeDialog opened={qrOpened} item={qrItem} onClose={() => setQrOpened(false)} />

      {/* Label printing reads the QR images from these canvases. */}
      <div style={{ display: "none" }} aria-hidden="true">
        {selectedItems.map((item) => (
          <QRCodeCanvas
            key={item.item_code}
            ref={(canvas) => {
              if (canvas) qrCanvases.current.set(item.item_code, canvas);
              else qrCanvases.current.delete(item.item_code);
            }}
            value={itemQrText(item.item_code)}
            size={144}
            level="M"
          />
        ))}
      </div>
    </Stack>
  );
}
