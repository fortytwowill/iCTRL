import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  Package,
  AlertTriangle,
  TrendingDown,
  Download,
  LayoutGrid,
  List,
  X,
  QrCode,
  Printer,
  CheckSquare,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import {
  TextInput,
  Button,
  Card,
  Badge,
  Table,
  Select,
  Skeleton,
  Checkbox,
  Modal,
  Text,
  Group,
  Stack,
  Flex,
  ActionIcon,
  Box,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadError } from "@/components/common/LoadError";
import surfaces from "@/components/ui/surfaces.module.css";
import statsStyles from "@/components/ui/dashboard.module.css";
import motionClasses from "@/components/ui/motion.module.css";
import { useItems, useABCThresholds, useCategories, useLocations } from "@/hooks/useInventory";
import {
  isLowStock,
  getLowStockThreshold,
  isOverstock,
  Item,
  DEFAULT_ABC_THRESHOLDS,
} from "@/types/inventory";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { useAuth } from "@/contexts/AuthContext";
import { PREDEFINED_FORMATS } from "@/components/profile/LabelFormatSettings";
import { AIAssistant } from "@/components/AIAssistant";
import { BRAND_GRADIENT } from "@/theme";
import { LowStockBanner } from "@/components/common/LowStockBanner";
import { STOCK_FILTER_PARAM } from "@/lib/stockFilter";
import { AskAICard } from "@/components/dashboard/AskAICard";

/** The values the item filter below actually implements. */
const STOCK_FILTER_VALUES: readonly string[] = ["all", "ok", "low", "out", "overstock"];

/**
 * A clearable Mantine Select hangs a 22px clear button in its right section.
 * Below this width that button covers the horizontal centre of the input, so
 * a click aimed at the middle of the control cleared the filter instead of
 * opening the list. The ABC select was 100px wide and did exactly that.
 */
export const MIN_CLEARABLE_SELECT_WIDTH = 120;

export const FILTER_SELECT_WIDTHS = {
  category: 140,
  abc: 140,
  stock: 120,
  location: 140,
} as const;

/** One money format for the stat tile, the table and the cards: grouped thousands, two decimals. */
function formatMoney(value: number): string {
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Both print paths build their document as a string, so item text must be escaped. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface ItemFilterState {
  search: string;
  categoryFilter: string;
  abcFilter: string;
  stockFilter: string;
  locationFilter: string;
}

/**
 * Whether anything is narrowing the item list, which decides between the
 * no-match and the empty-inventory message. Both the table and the grid read
 * it from here: they each had their own copy of the test and both omitted
 * locationFilter, so filtering to a location with no items told the user
 * their inventory was empty while it held thirty items.
 *
 * "all" is every select's own "no filter" option, so it does not count.
 */
export function hasActiveItemFilters({
  search,
  categoryFilter,
  abcFilter,
  stockFilter,
  locationFilter,
}: ItemFilterState): boolean {
  return (
    [categoryFilter, abcFilter, stockFilter, locationFilter].some(
      (value) => Boolean(value) && value !== "all",
    ) || Boolean(search.trim())
  );
}

export default function Dashboard() {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [abcFilter, setAbcFilter] = useState<string>("");
  const [searchParams, setSearchParams] = useSearchParams();
  const stockFilterParam = searchParams.get(STOCK_FILTER_PARAM) ?? "";
  // The URL is external input. An unrecognised value would otherwise sit in
  // the Select and match nothing, with no way for the user to see why.
  const stockFilter = STOCK_FILTER_VALUES.includes(stockFilterParam) ? stockFilterParam : "";
  const setStockFilter = useCallback(
    (value: string) => {
      const next = new URLSearchParams(searchParams);
      if (value) {
        next.set(STOCK_FILTER_PARAM, value);
      } else {
        next.delete(STOCK_FILTER_PARAM);
      }
      // replace: clearing a filter should not leave a step in the back stack.
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );
  const [locationFilter, setLocationFilter] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [qrItem, setQrItem] = useState<Item | undefined>();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemCodes, setSelectedItemCodes] = useState<string[]>([]);
  const bulkQrRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [tableOverflows, setTableOverflows] = useState(false);

  const { profile } = useAuth();

  const itemsQuery = useItems();

  const { data: items, isLoading: itemsLoading } = itemsQuery;
  const { data: thresholds, isLoading: thresholdsLoading } = useABCThresholds();
  const categoriesQuery = useCategories();
  const { data: categories } = categoriesQuery;
  const locationsQuery = useLocations();
  const { data: locations } = locationsQuery;

  const defaultThresholds = DEFAULT_ABC_THRESHOLDS;
  const activeThresholds = thresholds || defaultThresholds;
  const isLoading = itemsLoading || thresholdsLoading;

  const filteredItems = useMemo(() => {
    return items?.filter((item) => {
      let matchesSearch = true;
      if (search.trim()) {
        const searchWords = search.trim().toLowerCase().split(/\s+/);
        const statusText =
          item.amount === 0
            ? t("dashboard.outOfStock")
            : isLowStock(item, activeThresholds)
              ? t("dashboard.lowStock")
              : isOverstock(item)
                ? t("dashboard.overstock")
                : t("dashboard.inStock");
        const searchableText = [
          item.item_code,
          item.vendors?.name || "",
          item.vendor_code || "",
          item.description,
          item.category || "",
          item.abc_curve,
          statusText,
          String(item.amount),
          String(item.initial_quantity ?? ""),
          String(item.optimal_inventory),
          (item.amount * item.unit_value).toFixed(2),
        ]
          .join(" ")
          .toLowerCase();
        matchesSearch = searchWords.every((word) => searchableText.includes(word));
      }

      const matchesCategory = !categoryFilter || categoryFilter === "all" || item.category === categoryFilter;

      const matchesABC = !abcFilter || abcFilter === "all" || item.abc_curve === abcFilter;

      let matchesStock = true;
      if (stockFilter === "low") {
        matchesStock = isLowStock(item, activeThresholds);
      } else if (stockFilter === "out") {
        matchesStock = item.amount === 0;
      } else if (stockFilter === "overstock") {
        matchesStock = isOverstock(item);
      } else if (stockFilter === "ok") {
        matchesStock = item.amount > 0 && !isLowStock(item, activeThresholds) && !isOverstock(item);
      }

      const matchesLocation =
        !locationFilter || locationFilter === "all" || item.location_id === locationFilter;

      return matchesSearch && matchesCategory && matchesABC && matchesStock && matchesLocation;
    });
  }, [items, search, categoryFilter, abcFilter, stockFilter, activeThresholds, locationFilter, t]);

  const stats = useMemo(() => {
    const total = items?.length ?? 0;
    const lowStock =
      items?.filter((item) => isLowStock(item, activeThresholds) && item.amount > 0).length ?? 0;
    const outOfStock = items?.filter((item) => item.amount === 0).length ?? 0;
    const overstock = items?.filter((item) => isOverstock(item)).length ?? 0;
    const totalValue = items?.reduce((sum, item) => sum + item.amount * item.unit_value, 0) ?? 0;

    return { total, lowStock, outOfStock, overstock, totalValue };
  }, [items, activeThresholds]);

  const filtersActive = hasActiveItemFilters({
    search,
    categoryFilter,
    abcFilter,
    stockFilter,
    locationFilter,
  });

  const clearFilters = () => {
    setSearch("");
    setCategoryFilter("");
    setAbcFilter("");
    setStockFilter("");
    setLocationFilter("");
  };

  const totalFilteredItems = filteredItems?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFilteredItems / pageSize));
  const paginatedItems = useMemo(() => {
    if (!filteredItems) return [];
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);
  const selectedItems = useMemo(() => {
    if (!items || selectedItemCodes.length === 0) return [];
    const selectedSet = new Set(selectedItemCodes);
    return items.filter((item) => selectedSet.has(item.item_code));
  }, [items, selectedItemCodes]);
  const allVisibleSelected = useMemo(
    () =>
      paginatedItems.length > 0 && paginatedItems.every((item) => selectedItemCodes.includes(item.item_code)),
    [paginatedItems, selectedItemCodes],
  );

  // The table is min 1100 px wide, so it overflows even at 1024. The cue has to
  // follow the real overflow rather than a breakpoint, and sit above the table
  // where a user meets the clipped edge.
  useEffect(() => {
    const el = tableScrollRef.current;
    if (viewMode !== "table" || !el) {
      setTableOverflows(false);
      return;
    }
    const update = () => setTableOverflows(el.scrollWidth > el.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode, paginatedItems, pageSize, selectionMode]);

  // locationFilter used to be missing here, so filtering by location while on
  // page 3 left the user on an out-of-range page of the new, shorter list.
  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, abcFilter, stockFilter, locationFilter]);

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  useEffect(() => {
    if (selectionMode) return;
    setSelectedItemCodes([]);
  }, [selectionMode]);

  useEffect(() => {
    if (!items || selectedItemCodes.length === 0) return;
    const validCodes = new Set(items.map((item) => item.item_code));
    setSelectedItemCodes((prev) => prev.filter((code) => validCodes.has(code)));
  }, [items, selectedItemCodes.length]);

  const getStockStatus = (item: (typeof filteredItems)[number]) => {
    if (item.amount === 0)
      return { label: t("dashboard.outOfStock"), color: "red", variant: "filled" as const };
    if (isLowStock(item, activeThresholds)) {
      const threshold = getLowStockThreshold(item, activeThresholds);
      return {
        label: t("dashboard.lowStockThreshold", { threshold }),
        color: "orange",
        variant: "outline" as const,
      };
    }
    if (isOverstock(item))
      return { label: t("dashboard.overstock"), color: "orange", variant: "outline" as const };
    return { label: t("dashboard.inStock"), color: "green", variant: "filled" as const };
  };

  const handleExport = async () => {
    if (!filteredItems || isExporting) return;
    setIsExporting(true);
    try {
      // ExcelJS is ~277 kB gzipped. Dashboard is reached straight from the
      // landing page, so a static import put the whole spreadsheet writer
      // in front of the first paint.
      const { exportDashboardInventoryToExcel } = await import("@/lib/exportExcel");
      await exportDashboardInventoryToExcel(filteredItems, activeThresholds, "inventory_dashboard");
    } catch {
      notifications.show({
        title: t("dashboard.exportFailedTitle"),
        message: t("dashboard.exportFailedMessage"),
        color: "red",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const toggleItemSelection = (itemCode: string, checked: boolean) => {
    setSelectedItemCodes((prev) => {
      if (checked) {
        return prev.includes(itemCode) ? prev : [...prev, itemCode];
      }
      return prev.filter((code) => code !== itemCode);
    });
  };

  const toggleVisibleSelection = (checked: boolean) => {
    const visibleCodes = paginatedItems.map((item) => item.item_code);
    setSelectedItemCodes((prev) => {
      if (checked) {
        return Array.from(new Set([...prev, ...visibleCodes]));
      }
      const visibleSet = new Set(visibleCodes);
      return prev.filter((code) => !visibleSet.has(code));
    });
  };

  const handlePrintSelectedQRCodes = () => {
    if (selectedItems.length === 0) return;

    const format = profile?.labelFormat || PREDEFINED_FORMATS[0];
    const u = format.unit;

    let qrHeight = "85%";
    let qrMaxWidth = "50%";
    let codeFontSize = "11px";
    let nameFontSize = "9px";
    let nameLineClamp = "3";
    let gapSize = "2.5mm";

    switch (format.id) {
      case "5163":
        codeFontSize = "18px";
        nameFontSize = "14px";
        nameLineClamp = "4";
        gapSize = "4mm";
        break;
      case "5167":
        qrHeight = "95%";
        qrMaxWidth = "65%";
        codeFontSize = "9px";
        nameFontSize = "7px";
        nameLineClamp = "2";
        gapSize = "1.5mm";
        break;
      case "5164":
        codeFontSize = "26px";
        nameFontSize = "20px";
        nameLineClamp = "6";
        gapSize = "6mm";
        break;
      case "L7160":
        codeFontSize = "16px";
        nameFontSize = "12px";
        nameLineClamp = "4";
        gapSize = "3.5mm";
        break;
      default:
        break;
    }

    const payload = selectedItems
      .map((item) => {
        const canvas = bulkQrRefs.current[item.item_code];
        if (!canvas) return null;
        return {
          item,
          dataUrl: canvas.toDataURL("image/png"),
        };
      })
      .filter((entry): entry is { item: Item; dataUrl: string } => Boolean(entry));

    if (payload.length === 0) {
      notifications.show({
        title: t("nav.error"),
        message: t("dashboard.qrStillRendering"),
        color: "red",
      });
      return;
    }

    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    document.body.appendChild(iframe);
    // Attached before the document is written: write() and close() fire the
    // iframe's load event, and a handler attached afterwards never runs,
    // leaving the hidden iframe in the DOM for the life of the page.
    iframe.onload = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1200);
    };

    const iframeDoc = iframe.contentWindow?.document;
    if (!iframeDoc) {
      document.body.removeChild(iframe);
      return;
    }

    const cards = payload
      .map(
        ({ item, dataUrl }) => `
          <div class="label">
            <img class="qr" src="${dataUrl}" alt="QR" />
            <div class="info">
              <div class="code">${escapeHtml(item.item_code)}</div>
              <div class="name">${escapeHtml(item.description)}</div>
            </div>
          </div>
        `,
      )
      .join("");

    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(t("dashboard.printQrCodesDoc"))}</title>
          <style>
            * { box-sizing: border-box; }
            body {
              margin: 0;
              padding: 0;
              font-family: Arial, sans-serif;
              color: #111827;
              width: ${format.sheet.width}${u};
            }
            .grid {
              display: grid;
              grid-template-columns: repeat(${format.grid.columns}, ${format.label.width}${u});
              grid-auto-rows: ${format.label.height}${u};
              column-gap: ${format.gap.horizontal}${u};
              row-gap: ${format.gap.vertical}${u};
              padding-top: ${format.margins.top}${u};
              padding-bottom: ${format.margins.bottom}${u};
              padding-left: ${format.margins.left}${u};
              padding-right: ${format.margins.right}${u};
              justify-content: start;
            }
            .label {
              display: flex;
              flex-direction: row;
              align-items: center;
              justify-content: flex-start;
              page-break-inside: avoid;
              width: ${format.label.width}${u};
              height: ${format.label.height}${u};
              padding: 2mm;
              overflow: hidden;
              gap: ${gapSize};
            }
            .label img.qr {
              width: auto;
              height: ${qrHeight};
              max-width: ${qrMaxWidth};
              max-height: 40mm;
              object-fit: contain;
              flex-shrink: 0;
            }
            .info {
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              flex: 1;
              min-width: 0;
            }
            .code {
              font-size: ${codeFontSize};
              font-weight: 700;
              color: #111827;
              line-height: 1.2;
              margin-bottom: 1.5mm;
              text-align: center;
              word-break: break-word;
            }
            .name {
              font-size: ${nameFontSize};
              color: #4b5563;
              line-height: 1.2;
              text-align: center;
              word-break: break-word;
              display: -webkit-box;
              -webkit-line-clamp: ${nameLineClamp};
              -webkit-box-orient: vertical;
              overflow: hidden;
            }
            @page {
              size: ${format.sheet.width}${u} ${format.sheet.height}${u};
              margin: 0;
            }
          </style>
        </head>
        <body>
          <div class="grid">${cards}</div>
          <script>
            window.onload = function () {
              window.print();
              setTimeout(function () { window.close(); }, 100);
            };
          </script>
        </body>
      </html>
    `);
    iframeDoc.close();
  };

  const ABCBadge = ({ curve }: { curve: string }) => {
    const color = curve === "A" ? "red" : curve === "B" ? "orange" : "gray";
    return (
      <Badge variant="outline" color={color} fw={700}>
        {curve}
      </Badge>
    );
  };

  const QRCodeDialog = ({
    open,
    onOpenChange,
    qrValue,
    title,
    subtitle,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    qrValue?: string;
    title?: string;
    subtitle?: string;
  }) => {
    const qrRef = useRef<HTMLCanvasElement>(null);

    const handlePrint = () => {
      if (!qrValue || !title || !qrRef.current) return;

      try {
        const dataUrl = qrRef.current.toDataURL("image/png");

        const iframe = document.createElement("iframe");
        iframe.style.display = "none";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        document.body.appendChild(iframe);
        iframe.onload = () => {
          setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
          }, 1000);
        };

        const iframeDoc = iframe.contentWindow?.document;
        if (!iframeDoc) {
          document.body.removeChild(iframe);
          return;
        }

        iframeDoc.open();
        iframeDoc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>${escapeHtml(t("dashboard.printQrCodeDoc", { title }))}</title>
              <style>
                * { margin: 0; padding: 0; box-sizing: border-box; }
                body {
                  font-family: Arial, sans-serif;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  justify-content: center;
                  min-height: 100vh;
                  padding: 20px;
                }
                .qr-container { text-align: center; }
                .qr-code { margin-bottom: 20px; }
                .qr-code img { width: 200px; height: 200px; }
                .item-code { font-size: 24px; font-weight: bold; font-family: monospace; margin-bottom: 8px; }
                .item-desc { font-size: 14px; color: #666; }
                @media print {
                  body { margin: 0; padding: 0; }
                  @page { margin: 0; }
                }
              </style>
            </head>
            <body>
              <div class="qr-container">
                <div class="qr-code"><img src="${dataUrl}" alt="${escapeHtml(t("dashboard.qrCode"))}" /></div>
                <div class="item-code">${escapeHtml(title)}</div>
                ${subtitle ? `<div class="item-desc">${escapeHtml(subtitle)}</div>` : ""}
              </div>
              <script>
                window.onload = function() {
                  window.print();
                  setTimeout(function() { window.close(); }, 100);
                }
              </script>
            </body>
          </html>
        `);
        iframeDoc.close();
      } catch (error) {
        console.error("Print error:", error);
      }
    };

    return (
      <Modal
        opened={open}
        onClose={() => onOpenChange(false)}
        title={t("dashboard.qrCode")}
        size="md"
        centered
        variant="sheet"
      >
        {qrValue && (
          <Stack align="center" gap="md">
            <Box
              p="md"
              style={{
                backgroundColor: "#fff",
                borderRadius: "var(--mantine-radius-md)",
                border: "1px solid var(--mantine-color-default-border)",
              }}
            >
              <QRCodeCanvas ref={qrRef} value={qrValue} size={200} level="M" includeMargin={false} />
            </Box>
            <div style={{ textAlign: "center" }}>
              <Text fw={700} fz="lg" ff="monospace">
                {title}
              </Text>
              {subtitle && (
                <Text c="dimmed" fz="sm">
                  {subtitle}
                </Text>
              )}
            </div>
            <Button onClick={handlePrint} fullWidth leftSection={<QrCode size={16} />}>
              {t("dashboard.printQrCode")}
            </Button>
          </Stack>
        )}
      </Modal>
    );
  };

  const categoryData = [
    { value: "all", label: t("dashboard.allCategories") },
    ...(categories?.map((cat) => ({ value: cat.name, label: cat.name })) ?? []),
  ];

  const abcData = [
    { value: "all", label: t("dashboard.allAbc") },
    { value: "A", label: "A" },
    { value: "B", label: "B" },
    { value: "C", label: "C" },
  ];

  const stockData = [
    { value: "all", label: t("dashboard.allStock") },
    { value: "ok", label: t("dashboard.inStock") },
    { value: "low", label: t("dashboard.lowStock") },
    { value: "out", label: t("dashboard.outOfStock") },
    { value: "overstock", label: t("dashboard.overstock") },
  ];

  /**
   * `is_active` false means retired: the location stays for history but is not
   * offered for new work (server/db/schema.ts). This filter listed retired
   * locations as ordinary choices, which was the only place outside the
   * Locations page where the flag had any effect at all — none.
   *
   * A retired location still appears while it is the current selection, so an
   * active filter never silently widens to every location.
   */
  const locationData = [
    { value: "all", label: t("dashboard.allLocations") },
    ...(locations ?? [])
      .filter((loc) => loc.is_active || loc.id === locationFilter)
      .map((loc) => ({
        value: loc.id,
        label: loc.is_active ? loc.name : t("dashboard.retiredLabel", { name: loc.name }),
      })),
  ];

  // A failed load must not fall through to the zero counts and "No items in inventory" below.
  const failedQueries = [itemsQuery, categoriesQuery, locationsQuery].filter((query) => query.isError);
  if (failedQueries.length > 0) {
    return (
      <Stack gap="lg">
        <Text fz="xl" fw={700} variant="gradient" gradient={BRAND_GRADIENT}>
          {t("dashboard.title")}
        </Text>
        <LoadError
          message={t("dashboard.loadFailed")}
          onRetry={() => Promise.all(failedQueries.map((query) => query.refetch()))}
        />
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <AskAICard />
      <Flex
        direction={{ base: "column", sm: "row" }}
        justify="space-between"
        align={{ base: "stretch", sm: "center" }}
        gap="sm"
      >
        <Box style={{ minWidth: 0 }}>
          <Text fz="xl" fw={700} variant="gradient" gradient={BRAND_GRADIENT}>
            {t("dashboard.title")}
          </Text>
        </Box>
        <Group wrap="wrap" gap="xs">
          <Button
            onClick={() => setSelectionMode((prev) => !prev)}
            variant={selectionMode ? "light" : "default"}
            leftSection={<CheckSquare size={16} />}
          >
            {selectionMode ? t("dashboard.exitSelection") : t("dashboard.bulkQrPrint")}
          </Button>
          {selectionMode && selectedItems.length > 0 && (
            <Button onClick={handlePrintSelectedQRCodes} leftSection={<Printer size={16} />}>
              {t("dashboard.printQrCodes", { count: selectedItems.length })}
            </Button>
          )}
          <Button
            onClick={handleExport}
            loading={isExporting}
            variant="default"
            leftSection={<Download size={16} />}
          >
            {t("dashboard.exportBtn")}
          </Button>
          {/* Serial/Batch, Purchase Orders, Bundles and Reports used to sit
              here. None of them has a page or a server route, so every one
              dropped the user on the 404 screen. */}
          {/* A plain anchor here reloaded the document: auth was re-fetched,
              the query cache dropped and every dashboard filter lost. */}
          <Button component={Link} to="/locations" variant="default">
            {t("nav.locations")}
          </Button>
          <AIAssistant />
        </Group>
      </Flex>
      <LowStockBanner />

      <div className={statsStyles.stats}>
        <Card withBorder padding="md" radius="md">
          <Group justify="space-between" mb="xs">
            <Text fz="sm" fw={500} c="dimmed">
              {t("dashboard.totalItems")}
            </Text>
            <Package size={16} color="var(--mantine-color-blue-filled)" />
          </Group>
          <Skeleton visible={isLoading} w="fit-content" miw={48}>
            <Text fz="xl" fw={700}>
              {stats.total}
            </Text>
          </Skeleton>
        </Card>

        <Card withBorder padding="md" radius="md" className={statsStyles.wide}>
          <Group justify="space-between" mb="xs">
            <Text fz="sm" fw={500} c="dimmed">
              {t("dashboard.stockWarnings")}
            </Text>
            <TrendingDown size={16} color="var(--mantine-color-orange-filled)" />
          </Group>
          <Group gap="xl">
            <div>
              <Text fz="xs" c="dimmed" mb={2}>
                {t("dashboard.lowStock")}
              </Text>
              <Skeleton visible={isLoading} w="fit-content" miw={48}>
                <Text fz="xl" fw={700} c="orange">
                  {stats.lowStock}
                </Text>
              </Skeleton>
            </div>
            <div
              style={{
                width: 1,
                height: 32,
                backgroundColor: "var(--mantine-color-default-border)",
              }}
            />
            <div>
              <Text fz="xs" c="dimmed" mb={2}>
                {t("dashboard.overstock")}
              </Text>
              <Skeleton visible={isLoading} w="fit-content" miw={48}>
                <Text fz="xl" fw={700} c="orange">
                  {stats.overstock}
                </Text>
              </Skeleton>
            </div>
          </Group>
        </Card>

        <Card withBorder padding="md" radius="md">
          <Group justify="space-between" mb="xs">
            <Text fz="sm" fw={500} c="dimmed">
              {t("dashboard.outOfStock")}
            </Text>
            <AlertTriangle size={16} color="var(--mantine-color-red-filled)" />
          </Group>
          <Skeleton visible={isLoading} w="fit-content" miw={48}>
            <Text fz="xl" fw={700} c="red">
              {stats.outOfStock}
            </Text>
          </Skeleton>
        </Card>

        <Card withBorder padding="md" radius="md">
          <Group justify="space-between" mb="xs">
            <Text fz="sm" fw={500} c="dimmed">
              {t("dashboard.totalValue")}
            </Text>
            <Package size={16} color="var(--mantine-color-green-filled)" />
          </Group>
          <Skeleton visible={isLoading} w="fit-content" miw={48}>
            <Text fz="xl" fw={700} c="green">
              {formatMoney(stats.totalValue)}
            </Text>
          </Skeleton>
        </Card>
      </div>

      <Flex direction={{ base: "column", md: "row" }} gap="md" align={{ base: "stretch", md: "center" }}>
        <TextInput
          placeholder={t("dashboard.searchPlaceholder")}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          leftSection={<Search size={16} />}
          rightSection={
            search ? (
              <ActionIcon
                variant="subtle"
                size="md"
                onClick={() => setSearch("")}
                aria-label={t("dashboard.clearSearch")}
              >
                <X size={14} />
              </ActionIcon>
            ) : null
          }
          style={{ flex: 1 }}
        />

        <Group wrap="wrap" gap="xs">
          <Select
            value={categoryFilter || null}
            onChange={(val) => setCategoryFilter(val ?? "")}
            data={categoryData}
            placeholder={t("dashboard.category")}
            clearable
            clearButtonProps={{ size: "md" }}
            style={{ width: FILTER_SELECT_WIDTHS.category }}
          />
          <Select
            value={abcFilter || null}
            onChange={(val) => setAbcFilter(val ?? "")}
            data={abcData}
            placeholder={t("dashboard.abc")}
            clearable
            clearButtonProps={{ size: "md" }}
            style={{ width: FILTER_SELECT_WIDTHS.abc }}
          />
          <Select
            value={stockFilter || null}
            onChange={(val) => setStockFilter(val ?? "")}
            data={stockData}
            placeholder={t("dashboard.stock")}
            clearable
            clearButtonProps={{ size: "md" }}
            style={{ width: FILTER_SELECT_WIDTHS.stock }}
          />
          <Select
            value={locationFilter || null}
            onChange={(val) => setLocationFilter(val ?? "")}
            data={locationData}
            placeholder={t("dashboard.location")}
            clearable
            clearButtonProps={{ size: "md" }}
            style={{ width: FILTER_SELECT_WIDTHS.location }}
          />

          <Group gap={0}>
            <Button
              variant={viewMode === "table" ? "light" : "default"}
              size="compact-sm"
              onClick={() => setViewMode("table")}
              aria-label={t("dashboard.tableView")}
              aria-pressed={viewMode === "table"}
              className={surfaces.touchTarget}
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
              className={surfaces.touchTarget}
              style={{ borderRadius: "0 var(--mantine-radius-sm) var(--mantine-radius-sm) 0" }}
            >
              <LayoutGrid size={16} />
            </Button>
          </Group>
        </Group>
      </Flex>

      {(!isLoading && filteredItems) || selectionMode ? (
        <Flex
          direction={{ base: "column", sm: "row" }}
          justify="space-between"
          align={{ base: "stretch", sm: "flex-start" }}
          gap="sm"
        >
          <Stack gap={2}>
            {!isLoading && filteredItems && (
              <Text fz="sm" c="dimmed">
                {t("dashboard.showing", { shown: filteredItems.length, total: items?.length ?? 0 })}
              </Text>
            )}
            {selectionMode && (
              <Text fz="sm" c="dimmed">
                {t("dashboard.selectedForBulk", { count: selectedItems.length })}
              </Text>
            )}
          </Stack>
          {!isLoading && filteredItems && (
            <PageSizeSelector
              pageSize={pageSize}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
              justify="flex-end"
            />
          )}
        </Flex>
      ) : null}

      {viewMode === "table" ? (
        !isLoading && totalFilteredItems === 0 ? (
          // The message used to be a full-width row inside the 1100 px table,
          // which put it off-screen: a search with no matches looked blank.
          <Card withBorder padding="md" radius="md" ta="center">
            <EmptyState
              message={filtersActive ? t("dashboard.noItemsMatch") : t("dashboard.noItemsInInventory")}
              action={
                filtersActive ? (
                  <Button variant="default" onClick={clearFilters}>
                    {t("dashboard.clearFilters")}
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <Card withBorder padding={0} radius="md">
            {tableOverflows && (
              <Text size="xs" c="dimmed" ta="center" py={4}>
                {t("dashboard.scrollSideways")}
              </Text>
            )}
            <div ref={tableScrollRef} style={{ overflowX: "auto" }}>
              {/* The selection column is pinned too, so its width is the Code
                column's sticky offset. One variable keeps them in step: the
                table algorithm re-sizes columns, so a hard-coded offset drifts. */}
              <Table
                withTableBorder
                tabularNums
                miw={1100}
                style={{ "--select-col-w": "46px" } as React.CSSProperties}
              >
                <Table.Thead>
                  <Table.Tr>
                    {selectionMode && (
                      <Table.Th
                        w={46}
                        ta="center"
                        style={{
                          width: "var(--select-col-w)",
                          minWidth: "var(--select-col-w)",
                          position: "sticky",
                          left: 0,
                          zIndex: 3,
                          background: "var(--mantine-color-default)",
                        }}
                      >
                        <Checkbox
                          checked={allVisibleSelected}
                          onChange={(e) => toggleVisibleSelection(e.currentTarget.checked)}
                          aria-label={t("dashboard.selectVisible")}
                        />
                      </Table.Th>
                    )}
                    {/* The table is 1100 px wide inside a 320 px screen, so the
                      item's identity has to stay put while the other columns
                      scroll under it. */}
                    <Table.Th
                      w={140}
                      fw={700}
                      style={{
                        position: "sticky",
                        left: selectionMode ? "var(--select-col-w)" : 0,
                        zIndex: 2,
                        background: "var(--mantine-color-default)",
                      }}
                    >
                      {t("dashboard.colCode")}
                    </Table.Th>
                    <Table.Th w={80} fw={700}>
                      {t("dashboard.colVendorCode")}
                    </Table.Th>
                    <Table.Th miw={340} fw={700}>
                      {t("dashboard.colDescription")}
                    </Table.Th>
                    <Table.Th w={110} fw={700}>
                      {t("dashboard.category")}
                    </Table.Th>
                    <Table.Th w={90} fw={700}>
                      {t("dashboard.colVendor")}
                    </Table.Th>
                    <Table.Th w={40} ta="center" fw={700}>
                      {t("dashboard.abc")}
                    </Table.Th>
                    <Table.Th w={50} ta="right" fw={700}>
                      {t("dashboard.colQty")}
                    </Table.Th>
                    <Table.Th w={55} ta="right" fw={700}>
                      {t("dashboard.colOptimal")}
                    </Table.Th>
                    <Table.Th w={85} ta="right" fw={700}>
                      {t("dashboard.totalValue")}
                    </Table.Th>
                    <Table.Th w={190} ta="center" fw={700}>
                      {t("dashboard.colStatus")}
                    </Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {isLoading
                    ? Array.from({ length: 5 }).map((_, i) => (
                        <Table.Tr key={i}>
                          {selectionMode && (
                            <Table.Td ta="center">
                              <Skeleton h={16} w={16} mx="auto" />
                            </Table.Td>
                          )}
                          <Table.Td>
                            <Group gap="xs">
                              <Skeleton h={32} w={32} />
                              <Skeleton h={16} w={80} />
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <Skeleton h={16} w={80} />
                          </Table.Td>
                          <Table.Td>
                            <Skeleton h={16} w={192} />
                          </Table.Td>
                          <Table.Td>
                            <Skeleton h={16} w={64} />
                          </Table.Td>
                          <Table.Td>
                            <Skeleton h={16} w={96} />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Skeleton h={24} w={32} mx="auto" />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Skeleton h={16} w={40} ml="auto" />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Skeleton h={16} w={40} ml="auto" />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Skeleton h={16} w={56} ml="auto" />
                          </Table.Td>
                          <Table.Td ta="center">
                            <Skeleton h={24} w={80} mx="auto" />
                          </Table.Td>
                        </Table.Tr>
                      ))
                    : paginatedItems.map((item) => {
                        const status = getStockStatus(item);
                        const qtyColor =
                          item.amount === 0
                            ? "red"
                            : isLowStock(item, activeThresholds) && item.amount > 0
                              ? "orange"
                              : isOverstock(item)
                                ? "orange"
                                : undefined;
                        return (
                          <Table.Tr key={item.item_code}>
                            {selectionMode && (
                              <Table.Td
                                ta="center"
                                style={{
                                  width: "var(--select-col-w)",
                                  minWidth: "var(--select-col-w)",
                                  position: "sticky",
                                  left: 0,
                                  zIndex: 2,
                                  background: "var(--mantine-color-default)",
                                }}
                              >
                                <Checkbox
                                  checked={selectedItemCodes.includes(item.item_code)}
                                  onChange={(e) =>
                                    toggleItemSelection(item.item_code, e.currentTarget.checked)
                                  }
                                  aria-label={t("dashboard.selectItem", { code: item.item_code })}
                                />
                              </Table.Td>
                            )}
                            <Table.Td
                              style={{
                                position: "sticky",
                                left: selectionMode ? "var(--select-col-w)" : 0,
                                zIndex: 1,
                                background: "var(--mantine-color-default)",
                                borderRight: "1px solid var(--mantine-color-border)",
                              }}
                            >
                              <Group gap="xs" wrap="nowrap">
                                <ActionIcon
                                  variant="subtle"
                                  size="lg"
                                  onClick={() => {
                                    setQrItem(item);
                                    setQrDialogOpen(true);
                                  }}
                                  title={t("dashboard.generateQrCode")}
                                  aria-label={t("dashboard.generateQrCodeFor", { code: item.item_code })}
                                >
                                  <QrCode size={16} />
                                </ActionIcon>
                                <Text ff="monospace" fw={500} fz="sm" truncate>
                                  {item.item_code}
                                </Text>
                              </Group>
                            </Table.Td>
                            <Table.Td>
                              <Text
                                ff="monospace"
                                c="dimmed"
                                fz="xs"
                                truncate
                                maw={90}
                                title={item.vendor_code || "-"}
                              >
                                {item.vendor_code || "-"}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Text truncate title={item.description}>
                                {item.description}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Text fz="xs" c="dimmed" truncate maw={100} title={item.category || "-"}>
                                {item.category || "-"}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Text fz="xs" c="dimmed" truncate maw={110} title={item.vendors?.name || "-"}>
                                {item.vendors?.name || "-"}
                              </Text>
                            </Table.Td>
                            <Table.Td ta="center">
                              <ABCBadge curve={item.abc_curve} />
                            </Table.Td>
                            <Table.Td ta="right" fw={700} c={qtyColor}>
                              {item.amount}
                            </Table.Td>
                            <Table.Td ta="right" c="dimmed">
                              {item.optimal_inventory}
                            </Table.Td>
                            <Table.Td ta="right">{formatMoney(item.amount * item.unit_value)}</Table.Td>
                            <Table.Td ta="center">
                              <Badge variant={status.variant} color={status.color} size="sm">
                                {status.label}
                              </Badge>
                            </Table.Td>
                          </Table.Tr>
                        );
                      })}
                </Table.Tbody>
              </Table>
            </div>
          </Card>
        )
      ) : (
        <div
          style={{
            display: "grid",
            gap: "var(--mantine-spacing-md)",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          }}
        >
          {isLoading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} withBorder padding="md" radius="md">
                <Skeleton h={170} />
              </Card>
            ))
          ) : totalFilteredItems === 0 ? (
            <Card withBorder padding="md" radius="md" ta="center" style={{ gridColumn: "1 / -1" }}>
              <EmptyState
                message={filtersActive ? t("dashboard.noItemsMatch") : t("dashboard.noItemsInInventory")}
                action={
                  filtersActive ? (
                    <Button variant="default" onClick={clearFilters}>
                      {t("dashboard.clearFilters")}
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            paginatedItems.map((item, index) => {
              const status = getStockStatus(item);
              const qtyColor =
                item.amount === 0
                  ? "red"
                  : isLowStock(item, activeThresholds) && item.amount > 0
                    ? "orange"
                    : isOverstock(item)
                      ? "orange"
                      : undefined;
              return (
                <Card
                  key={item.item_code}
                  withBorder
                  padding="md"
                  radius="md"
                  className={motionClasses.staggerItem}
                  style={{ position: "relative", "--i": index } as React.CSSProperties}
                >
                  {selectionMode && (
                    <div style={{ position: "absolute", right: 12, top: 12 }}>
                      <Checkbox
                        checked={selectedItemCodes.includes(item.item_code)}
                        onChange={(e) => toggleItemSelection(item.item_code, e.currentTarget.checked)}
                        aria-label={t("dashboard.selectItem", { code: item.item_code })}
                      />
                    </div>
                  )}
                  <Group justify="space-between" align="flex-start" mb="sm">
                    <div>
                      <Text ff="monospace" fz="xs" c="dimmed">
                        {item.item_code}
                      </Text>
                      <Text fw={500} lineClamp={2}>
                        {item.description}
                      </Text>
                      <Text fz="xs" c="dimmed" mt={4}>
                        {t("dashboard.vendorWithName", { name: item.vendors?.name || "-" })}
                      </Text>
                    </div>
                    <Group gap={4}>
                      <ActionIcon
                        variant="subtle"
                        color="blue"
                        size="lg"
                        onClick={() => {
                          setQrItem(item);
                          setQrDialogOpen(true);
                        }}
                        title={t("dashboard.generateQrCode")}
                        aria-label={t("dashboard.generateQrCodeFor", { code: item.item_code })}
                        className={surfaces.touchTarget}
                      >
                        <QrCode size={16} />
                      </ActionIcon>
                      <ABCBadge curve={item.abc_curve} />
                    </Group>
                  </Group>

                  <Group justify="space-between" mb="sm">
                    <Badge variant="light" size="sm">
                      {item.category}
                    </Badge>
                    <Text fz="xl" fw={700} c={qtyColor}>
                      {item.amount}
                    </Text>
                  </Group>

                  <Group justify="space-between" mb="sm">
                    <Text fz="xs" c="dimmed">
                      {t("dashboard.optimalWithValue", { value: item.optimal_inventory })}
                    </Text>
                    <Text fz="xs" c="dimmed">
                      {formatMoney(item.amount * item.unit_value)}
                    </Text>
                  </Group>

                  <Badge variant={status.variant} color={status.color} size="sm" fullWidth>
                    {status.label}
                  </Badge>
                </Card>
              );
            })
          )}
        </div>
      )}

      {!isLoading && filteredItems && (
        <PageNavigation
          totalItems={totalFilteredItems}
          page={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          itemLabel={t("dashboard.itemsLabel")}
        />
      )}

      <QRCodeDialog
        open={qrDialogOpen}
        onOpenChange={(open) => {
          setQrDialogOpen(open);
          if (!open) setQrItem(undefined);
        }}
        qrValue={qrItem ? `Item code: ${qrItem.item_code}` : ""}
        title={qrItem?.item_code}
        subtitle={qrItem?.description}
      />

      <div style={{ display: "none" }} aria-hidden="true">
        {selectedItems.map((item) => (
          <QRCodeCanvas
            key={`bulk-${item.item_code}`}
            ref={(node) => {
              bulkQrRefs.current[item.item_code] = node;
            }}
            value={`Item code: ${item.item_code}`}
            size={144}
            level="M"
            includeMargin={false}
          />
        ))}
      </div>
    </Stack>
  );
}
