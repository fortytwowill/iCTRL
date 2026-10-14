import { useState, useMemo, useRef, useEffect } from "react";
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
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
 import { useItems, useABCThresholds, useCategories, useLocations, usePurchaseOrders } from "@/hooks/useInventory";
import { isLowStock, getLowStockThreshold, isOverstock, ABCThresholds, Item } from "@/types/inventory";
import { exportDashboardInventoryToExcel } from "@/lib/exportExcel";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PAGE_SIZE,
  PageNavigation,
  PageSizeSelector,
} from "@/components/common/ListPaginationControls";
import { toast } from "sonner";
import {
  trackBulkOperation,
  trackChartInteraction,
  trackDashboardViewed,
  trackExportRequested,
  trackFilterApplied,
  trackQRCodeGenerated,
  trackSearchPerformed,
} from "@/lib/analytics";
import { useAuth } from "@/contexts/AuthContext";
import { PREDEFINED_FORMATS } from "@/components/profile/LabelFormatSettings";
 import { LowStockBanner } from "@/components/common/LowStockBanner";

const DASHBOARD_VIEWED_SESSION_KEY = "analytics_dashboard_viewed";

export default function Dashboard() {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [abcFilter, setAbcFilter] = useState<string>("");
  const [stockFilter, setStockFilter] = useState<string>("");
 const [locationFilter, setLocationFilter] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [qrItem, setQrItem] = useState<Item | undefined>();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemCodes, setSelectedItemCodes] = useState<string[]>([]);
  const bulkQrRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const { profile } = useAuth();

  const { data: items, isLoading: itemsLoading } = useItems();
  const { data: thresholds, isLoading: thresholdsLoading } = useABCThresholds();
  const { data: categories } = useCategories();
 const { data: locations } = useLocations();
 const { data: purchaseOrders } = usePurchaseOrders();

  const defaultThresholds: ABCThresholds = { A: 30, B: 20, C: 10 };
  const activeThresholds = thresholds || defaultThresholds;
  const isLoading = itemsLoading || thresholdsLoading;

  const filteredItems = useMemo(() => {
    return items?.filter((item) => {
      // Real-time fuzzy search: all typed words must match at least one visible field
      let matchesSearch = true;
      if (search.trim()) {
        const searchWords = search.trim().toLowerCase().split(/\s+/);
        const statusText = item.amount === 0
          ? "out of stock"
          : isLowStock(item, activeThresholds)
            ? "low stock"
            : isOverstock(item)
              ? "overstock"
              : "in stock";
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
        ].join(" ").toLowerCase();
        matchesSearch = searchWords.every((word) => searchableText.includes(word));
      }

      // Category filter
      const matchesCategory = !categoryFilter || categoryFilter === "all" || item.category === categoryFilter;

      // ABC filter
      const matchesABC = !abcFilter || abcFilter === "all" || item.abc_curve === abcFilter;

      // Stock filter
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

 // Location filter
 const matchesLocation = !locationFilter || locationFilter === "all" || item.location_id === locationFilter;

 return matchesSearch && matchesCategory && matchesABC && matchesStock && matchesLocation;
    });
 }, [items, search, categoryFilter, abcFilter, stockFilter, activeThresholds, locationFilter]);

  const stats = useMemo(() => {
    const total = items?.length ?? 0;
    const lowStock = items?.filter((item) => isLowStock(item, activeThresholds) && item.amount > 0).length ?? 0;
    const outOfStock = items?.filter((item) => item.amount === 0).length ?? 0;
    const overstock = items?.filter((item) => isOverstock(item)).length ?? 0;
    const totalValue = items?.reduce((sum, item) => sum + item.amount * item.unit_value, 0) ?? 0;

    return { total, lowStock, outOfStock, overstock, totalValue };
  }, [items, activeThresholds]);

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
    () => paginatedItems.length > 0 && paginatedItems.every((item) => selectedItemCodes.includes(item.item_code)),
    [paginatedItems, selectedItemCodes]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, abcFilter, stockFilter]);

  useEffect(() => {
    const hasTrackedInSession = window.sessionStorage.getItem(DASHBOARD_VIEWED_SESSION_KEY) === "1";
    if (!hasTrackedInSession) {
      trackDashboardViewed({ viewMode });
      window.sessionStorage.setItem(DASHBOARD_VIEWED_SESSION_KEY, "1");
    }
  }, [viewMode]);

  useEffect(() => {
    const trimmedQuery = search.trim();
    if (!trimmedQuery) return;

    const timeoutId = window.setTimeout(() => {
      trackSearchPerformed({
        queryLength: trimmedQuery.length,
        resultCount: filteredItems?.length ?? 0,
      });
    }, 350);

    return () => window.clearTimeout(timeoutId);
  }, [search, filteredItems?.length]);

  useEffect(() => {
    const activeFilterCount = [categoryFilter, abcFilter, stockFilter].filter(
      (value) => Boolean(value) && value !== "all"
    ).length;
    if (activeFilterCount === 0) return;

    trackFilterApplied({
      filterType: "dashboard",
      filterCount: activeFilterCount,
    });
  }, [categoryFilter, abcFilter, stockFilter]);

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
    if (item.amount === 0) return { label: "Out of Stock", variant: "destructive" as const };
    if (isLowStock(item, activeThresholds)) {
      const threshold = getLowStockThreshold(item, activeThresholds);
      return { label: `Low Stock (≤${threshold})`, variant: "warning" as const };
    }
    if (isOverstock(item)) return { label: "Overstock", variant: "warning" as const };
    return { label: "In Stock", variant: "default" as const };
  };

  const handleExport = async () => {
    if (filteredItems) {
      trackExportRequested({
        exportType: "excel",
        recordCount: filteredItems.length,
        sourcePage: "dashboard",
      });
      await exportDashboardInventoryToExcel(filteredItems, activeThresholds, "inventory_dashboard");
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
    trackBulkOperation({
      operationType: "bulk_qr_print",
      affectedCount: selectedItems.length,
    });

    const format = profile?.label_format || PREDEFINED_FORMATS[0];
    const u = format.unit;

    let qrHeight = "85%";
    let qrMaxWidth = "50%";
    let codeFontSize = "11px";
    let nameFontSize = "9px";
    let nameLineClamp = "3";
    let gapSize = "2.5mm";

    switch(format.id) {
      case "5163": // 4 x 2 inches
        codeFontSize = "18px";
        nameFontSize = "14px";
        nameLineClamp = "4";
        gapSize = "4mm";
        break;
      case "5167": // 1.75 x 0.5 inches
        qrHeight = "95%";
        qrMaxWidth = "65%";
        codeFontSize = "9px";
        nameFontSize = "7px";
        nameLineClamp = "2";
        gapSize = "1.5mm";
        break;
      case "5164": // 4 x 3.33 inches
        codeFontSize = "26px";
        nameFontSize = "20px";
        nameLineClamp = "6";
        gapSize = "6mm";
        break;
      case "L7160": // 63.5 x 38.1 mm
        codeFontSize = "16px";
        nameFontSize = "12px";
        nameLineClamp = "4";
        gapSize = "3.5mm";
        break;
      default: // Includes "5160" and "custom"
        break;
    }

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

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
      toast.error("QR codes are still rendering. Please try again.");
      return;
    }

    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    document.body.appendChild(iframe);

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
        `
      )
      .join("");

    iframeDoc.open();
    iframeDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Print QR Codes</title>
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
              justify-content: flex-start; /* QR on the left */
              page-break-inside: avoid;
              width: ${format.label.width}${u};
              height: ${format.label.height}${u};
              padding: 2mm;
              overflow: hidden;
              gap: ${gapSize};
            }
            .label img.qr {
              width: auto;
              height: ${qrHeight}; /* Use more vertical area */
              max-width: ${qrMaxWidth}; /* Prevent it from overtaking the text too much */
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

    iframe.onload = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1200);
    };
  };

  const ABCBadge = ({ curve }: { curve: string }) => (
    <Badge
      variant="outline"
      className={cn(
        "font-bold",
        curve === "A" && "border-destructive text-destructive bg-destructive/10",
        curve === "B" && "border-warning text-warning bg-warning/10",
        curve === "C" && "border-muted-foreground",
      )}
    >
      {curve}
    </Badge>
  );

  // QR Code Dialog Component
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
    const [qrDataUrl, setQrDataUrl] = useState<string>("");

    useEffect(() => {
      if (qrValue && open && qrRef.current) {
        // Small delay to ensure the QRCodeCanvas is rendered
        const timer = setTimeout(() => {
          if (qrRef.current) {
            const dataUrl = qrRef.current.toDataURL("image/png");
            setQrDataUrl(dataUrl);
          }
        }, 200);
        return () => clearTimeout(timer);
      }
    }, [qrValue, open]);

    const handlePrint = () => {
      if (!qrValue || !title || !qrRef.current) return;
      
      try {
        const dataUrl = qrRef.current.toDataURL("image/png");
        
        // Create hidden iframe for printing
        const iframe = document.createElement('iframe');
        iframe.style.display = 'none';
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        document.body.appendChild(iframe);
        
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
              <title>Print QR Code - ${title}</title>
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
                <div class="qr-code"><img src="${dataUrl}" alt="QR Code" /></div>
                <div class="item-code">${title}</div>
                ${subtitle ? `<div class="item-desc">${subtitle}</div>` : ''}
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
        
        // Clean up iframe after printing
        iframe.onload = () => {
          setTimeout(() => {
            document.body.removeChild(iframe);
          }, 1000);
        };
      } catch (error) {
        console.error("Print error:", error);
      }
    };

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>QR Code</DialogTitle>
          </DialogHeader>
          {qrValue && (
            <div className="flex flex-col items-center space-y-4">
              <div className="bg-white p-4 rounded-lg border">
                <QRCodeCanvas
                  ref={qrRef}
                  value={qrValue}
                  size={200}
                  level="M"
                  includeMargin={false}
                />
              </div>
              <div className="text-center">
                <p className="font-mono font-bold text-lg">{title}</p>
                {subtitle && <p className="text-muted-foreground text-sm">{subtitle}</p>}
              </div>
              <Button onClick={handlePrint} className="w-full">
                <QrCode className="h-4 w-4 mr-2" />
                Print QR Code
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold gradient-text">Inventory Dashboard</h1>
          <p className="text-muted-foreground text-sm">Track and manage your stock levels with ABC analysis</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setSelectionMode((prev) => !prev)}
            variant={selectionMode ? "secondary" : "outline"}
            className="shrink-0 self-start sm:self-auto"
          >
            <CheckSquare className="h-4 w-4 mr-2" />
            {selectionMode ? "Exit Selection" : "Bulk QR Print"}
          </Button>
          {selectionMode && selectedItems.length > 0 && (
            <Button onClick={handlePrintSelectedQRCodes} className="shrink-0 self-start sm:self-auto">
              <Printer className="h-4 w-4 mr-2" />
              Print QR Codes ({selectedItems.length})
            </Button>
          )}
          <Button onClick={handleExport} variant="outline" className="shrink-0 self-start sm:self-auto">
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
 <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
 <a href="/serial-batch">Serial/Batch</a>
 </Button>
 <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
 <a href="/purchase-orders">Purchase Orders</a>
 </Button>
 <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
 <a href="/locations">Locations</a>
 </Button>
 <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
 <a href="/bundles">Bundles</a>
 </Button>
 <Button asChild variant="outline" className="shrink-0 self-start sm:self-auto">
 <a href="/reports">Reports</a>
 </Button>
        </div>
 <LowStockBanner />
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card className="glass-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Items</CardTitle>
            <Package className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Stock Warnings</CardTitle>
            <TrendingDown className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-6">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Low Stock</p>
                <div className="text-2xl font-bold text-warning">{stats.lowStock}</div>
              </div>
              <div className="h-8 w-px bg-border" />
              <div>
                <p className="text-xs text-muted-foreground mb-1">Overstock</p>
                <div className="text-2xl font-bold text-warning">{stats.overstock}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Out of Stock</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats.outOfStock}</div>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Value</CardTitle>
            <Package className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">
              ${stats.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </CardContent>
        </Card>
       <Card className="glass-card">
         <CardHeader className="flex flex-row items-center justify-between pb-2">
           <CardTitle className="text-sm font-medium text-muted-foreground">Purchase Orders</CardTitle>
           <Package className="h-4 w-4 text-primary" />
         </CardHeader>
         <CardContent>
           <div className="text-2xl font-bold">{purchaseOrders?.length || 0}</div>
         </CardContent>
       </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by item code, vendor name/code, description, category, ABC, quantity..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 pr-10"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex gap-2 flex-wrap">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories?.map((cat) => (
                <SelectItem key={cat.id} value={cat.name}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={abcFilter} onValueChange={setAbcFilter}>
            <SelectTrigger className="w-[100px]">
              <SelectValue placeholder="ABC" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ABC</SelectItem>
              <SelectItem value="A">A</SelectItem>
              <SelectItem value="B">B</SelectItem>
              <SelectItem value="C">C</SelectItem>
            </SelectContent>
          </Select>

          <Select value={stockFilter} onValueChange={setStockFilter}>
            <SelectTrigger className="w-[120px]">
              <SelectValue placeholder="Stock" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Stock</SelectItem>
              <SelectItem value="ok">In Stock</SelectItem>
              <SelectItem value="low">Low Stock</SelectItem>
              <SelectItem value="out">Out of Stock</SelectItem>
              <SelectItem value="overstock">Overstock</SelectItem>
            </SelectContent>
          </Select>
           <Select value={locationFilter} onValueChange={setLocationFilter}>
             <SelectTrigger className="w-[140px]">
               <SelectValue placeholder="Location" />
             </SelectTrigger>
             <SelectContent>
               <SelectItem value="all">All Locations</SelectItem>
               {locations?.map((loc) => (
                 <SelectItem key={loc.id} value={loc.id}>
                   {loc.name}
                 </SelectItem>
               ))}
             </SelectContent>
           </Select>

          <div className="flex border rounded-md">
            <Button
              variant={viewMode === "table" ? "secondary" : "ghost"}
              size="icon"
              className="rounded-r-none"
              onClick={() => {
                setViewMode("table");
                trackChartInteraction({ chartType: "inventory_view_mode", action: "filter" });
              }}
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              className="rounded-l-none"
              onClick={() => {
                setViewMode("grid");
                trackChartInteraction({ chartType: "inventory_view_mode", action: "filter" });
              }}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Results count */}
      {(!isLoading && filteredItems) || selectionMode ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            {!isLoading && filteredItems && (
              <p className="text-sm text-muted-foreground">
                Showing {filteredItems.length} of {items?.length ?? 0} items
              </p>
            )}
            {selectionMode && (
              <p className="text-sm text-muted-foreground">
                Selected {selectedItems.length} item{selectedItems.length === 1 ? "" : "s"} for bulk QR printing
              </p>
            )}
          </div>
          {!isLoading && filteredItems && (
            <PageSizeSelector
              pageSize={pageSize}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
              className="justify-end"
            />
          )}
        </div>
      ) : null}

      {/* Items Display */}
      {viewMode === "table" ? (
        <Card className="glass-card">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table className="min-w-[1100px]">
                <TableHeader className="bg-muted/60">
                  <TableRow className="border-b-2 border-border">
                    {selectionMode && (
                      <TableHead className="w-[46px] text-center">
                        <Checkbox
                          checked={allVisibleSelected}
                          onCheckedChange={(checked) => toggleVisibleSelection(Boolean(checked))}
                          aria-label="Select visible items"
                        />
                      </TableHead>
                    )}
                    <TableHead className="w-[140px] font-bold text-foreground">Code</TableHead>
                    <TableHead className="w-[80px] font-bold text-foreground">Vendor Code</TableHead>
                    <TableHead className="min-w-[340px] font-bold text-foreground">Description</TableHead>
                    <TableHead className="w-[110px] font-bold text-foreground">Category</TableHead>
                    <TableHead className="w-[90px] font-bold text-foreground">Vendor</TableHead>
                    <TableHead className="w-[40px] text-center font-bold text-foreground">ABC</TableHead>
                    <TableHead className="w-[50px] text-center font-bold text-foreground">Qty</TableHead>
                    <TableHead className="w-[55px] text-center font-bold text-foreground">Optimal</TableHead>
                    <TableHead className="w-[75px] text-center font-bold text-foreground">TT Value</TableHead>
                    <TableHead className="w-[190px] text-center font-bold text-foreground">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i}>
                        {selectionMode && (
                          <TableCell className="text-center">
                            <Skeleton className="h-4 w-4 mx-auto" />
                          </TableCell>
                        )}
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Skeleton className="h-8 w-8" />
                            <Skeleton className="h-4 w-20" />
                          </div>
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-4 w-20" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-4 w-48" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-4 w-16" />
                        </TableCell>
                        <TableCell>
                          <Skeleton className="h-4 w-24" />
                        </TableCell>
                        <TableCell className="text-center">
                          <Skeleton className="h-6 w-8 mx-auto" />
                        </TableCell>
                        <TableCell className="text-center">
                          <Skeleton className="h-4 w-10 mx-auto" />
                        </TableCell>
                        <TableCell className="text-center">
                          <Skeleton className="h-4 w-10 mx-auto" />
                        </TableCell>
                        <TableCell className="text-center">
                          <Skeleton className="h-4 w-14 mx-auto" />
                        </TableCell>
                        <TableCell className="text-center">
                          <Skeleton className="h-6 w-20 mx-auto" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : totalFilteredItems === 0 ? (
                    <TableRow>
                      <TableCell colSpan={selectionMode ? 11 : 10} className="text-center py-8 text-muted-foreground">
                        {search || categoryFilter || abcFilter || stockFilter
                          ? "No items match your filters"
                          : "No items in inventory"}
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedItems.map((item) => {
                      const status = getStockStatus(item);
                      return (
                        <TableRow key={item.item_code}>
                          {selectionMode && (
                            <TableCell className="text-center">
                              <Checkbox
                                checked={selectedItemCodes.includes(item.item_code)}
                                onCheckedChange={(checked) =>
                                  toggleItemSelection(item.item_code, Boolean(checked))
                                }
                                aria-label={`Select ${item.item_code}`}
                              />
                            </TableCell>
                          )}
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 shrink-0"
                                onClick={() => {
                                  setQrItem(item);
                                  setQrDialogOpen(true);
                                  trackQRCodeGenerated({
                                    sourcePage: "dashboard",
                                    itemCode: item.item_code,
                                  });
                                }}
                                title="Generate QR Code"
                              >
                                <QrCode className="h-4 w-4" />
                              </Button>
                              <span className="font-mono font-medium text-sm truncate">{item.item_code}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground text-xs truncate max-w-[90px]" title={item.vendor_code || "-"}>
                            {item.vendor_code || "-"}
                          </TableCell>
                          <TableCell className="truncate max-w-0" title={item.description}>
                            <span className="block truncate">{item.description}</span>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground truncate max-w-[100px]" title={item.category || "-"}>
                            {item.category || "-"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground truncate max-w-[110px]" title={item.vendors?.name || "-"}>
                            {item.vendors?.name || "-"}
                          </TableCell>
                          <TableCell className="text-center">
                            <ABCBadge curve={item.abc_curve} />
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-center font-bold tabular-nums",
                              item.amount === 0 && "text-destructive",
                              isLowStock(item, activeThresholds) && item.amount > 0 && "text-warning",
                              isOverstock(item) && "text-warning",
                            )}
                          >
                            {item.amount}
                          </TableCell>
                          <TableCell className="text-center text-muted-foreground tabular-nums">
                            {item.optimal_inventory}
                          </TableCell>
                          <TableCell className="text-center tabular-nums">
                            ${(item.amount * item.unit_value).toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={status.variant === "warning" ? "outline" : status.variant}
                              className={cn(
                                "whitespace-nowrap px-2 text-[11px] sm:text-xs",
                                status.variant === "warning" && "border-warning text-warning bg-warning/10",
                              )}
                            >
                              {status.label}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {isLoading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} className="glass-card">
                <CardContent className="p-4">
                  <Skeleton className="h-24 w-full" />
                </CardContent>
              </Card>
            ))
          ) : totalFilteredItems === 0 ? (
            <Card className="glass-card col-span-full">
              <CardContent className="py-12 text-center text-muted-foreground">
                {search || categoryFilter || abcFilter || stockFilter
                  ? "No items match your filters"
                  : "No items in inventory"}
              </CardContent>
            </Card>
          ) : (
            paginatedItems.map((item) => {
              const status = getStockStatus(item);
              return (
                <Card key={item.item_code} className="glass-card relative hover:border-primary/30 transition-colors cursor-pointer">
                  <CardContent className="p-4 space-y-3">
                    {selectionMode && (
                      <div className="absolute right-3 top-3">
                        <Checkbox
                          checked={selectedItemCodes.includes(item.item_code)}
                          onCheckedChange={(checked) =>
                            toggleItemSelection(item.item_code, Boolean(checked))
                          }
                          aria-label={`Select ${item.item_code}`}
                        />
                      </div>
                    )}
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs text-muted-foreground">{item.item_code}</p>
                        <p className="font-medium line-clamp-2">{item.description}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Vendor: {item.vendors?.name || "-"}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-500/10"
                          onClick={() => {
                            setQrItem(item);
                            setQrDialogOpen(true);
                            trackQRCodeGenerated({
                              sourcePage: "dashboard",
                              itemCode: item.item_code,
                            });
                          }}
                          title="Generate QR Code"
                        >
                          <QrCode className="h-4 w-4" />
                        </Button>
                        <ABCBadge curve={item.abc_curve} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <Badge variant="secondary" className="text-xs">
                        {item.category}
                      </Badge>
                      <span
                        className={cn(
                          "text-2xl font-bold",
                          item.amount === 0 && "text-destructive",
                          isLowStock(item, activeThresholds) && item.amount > 0 && "text-warning",
                          isOverstock(item) && "text-warning",
                        )}
                      >
                        {item.amount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Optimal: {item.optimal_inventory}</span>
                      <span>${(item.amount * item.unit_value).toFixed(2)}</span>
                    </div>

                    <Badge
                      variant={status.variant === "warning" ? "outline" : status.variant}
                      className={cn(
                        "w-full justify-center whitespace-nowrap px-2 text-[11px] sm:text-xs",
                        status.variant === "warning" && "border-warning text-warning bg-warning/10",
                      )}
                    >
                      {status.label}
                    </Badge>
                  </CardContent>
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
          itemLabel="items"
        />
      )}

      {/* QR Code Dialog */}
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

      <div className="hidden" aria-hidden="true">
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
    </div>
  );
}
