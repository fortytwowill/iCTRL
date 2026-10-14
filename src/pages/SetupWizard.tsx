import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ExcelJS from "exceljs";
import {
  Upload, FileSpreadsheet, ArrowRight, ArrowLeft,
  CheckCircle2, XCircle, AlertTriangle, Loader2,
  Settings2, Eye, Download, RotateCcw, Package
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getPlanLimitsSnapshot } from "@/lib/planLimits";
import {
  trackWizardStepStarted,
  trackWizardStepCompleted,
  trackWizardAbandoned,
  trackWizardCompleted,
  trackItemCreated,
} from "@/lib/analytics";

// ─── Types ────────────────────────────────────────────────────────────────────
type WizardStep = "upload" | "map" | "configure" | "preview" | "import";

interface RawRow {
  [key: string]: string | number | null;
}

interface MappedItem {
  description: string;
  amount: number;
  category: string | null;
  initial_quantity: number | null;
  optimal_inventory: number | null;
  restock_level: number | null;
  unit_value: number | null;
  vendor_code: string | null;
  abc_curve: "A" | "B" | "C" | null;
   location_id: string | null;
  // Generated
  item_code: string;
  _rowIndex: number;
  _errors: string[];
}

// DB column definitions for mapping
const DB_COLUMNS = [
  { key: "description",       label: "Description",        required: true,  type: "string"  },
  { key: "amount",            label: "Current Quantity",    required: false, type: "number"  },
  { key: "category",          label: "Category",            required: false, type: "string"  },
  { key: "initial_quantity",  label: "Initial Quantity",    required: false, type: "number"  },
  { key: "optimal_inventory", label: "Optimal Inventory",   required: false, type: "number"  },
  { key: "restock_level",     label: "Restock Level",       required: false, type: "number"  },
  { key: "unit_value",        label: "Unit Value ($)",       required: false, type: "number"  },
  { key: "vendor_code",label: "Vendor Code",   required: false, type: "string"  },
  { key: "abc_curve",         label: "ABC Classification",  required: false, type: "abc"     },
   { key: "location_id", label: "Location ID", required: false, type: "string" },
] as const;

type DbColumnKey = typeof DB_COLUMNS[number]["key"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Parses a CSV string into rows, correctly handling quoted fields with commas. */
function parseCSVText(text: string): RawRow[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0) return [];

  const parseRow = (line: string): string[] => {
    const result: string[] = [];
    let inQuote = false;
    let cell = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuote && line[i + 1] === '"') { cell += '"'; i++; }
        else inQuote = !inQuote;
      } else if (ch === "," && !inQuote) {
        result.push(cell);
        cell = "";
      } else {
        cell += ch;
      }
    }
    result.push(cell);
    return result;
  };

  const headers = parseRow(lines[0]);
  return lines.slice(1)
    .filter((l) => l.trim())
    .map((line) => {
      const values = parseRow(line);
      const obj: RawRow = {};
      headers.forEach((h, i) => { obj[h.trim()] = values[i]?.trim() ?? null; });
      return obj;
    });
}

function autoDetectMapping(headers: string[]): Record<DbColumnKey, string> {
  const normalized = (s: string) => s.toLowerCase().replace(/[\s_-]/g, "");
  const mapping: Record<string, string> = {};

  const patterns: Record<DbColumnKey, string[]> = {
    description:       ["description", "name", "itemname", "productname", "item", "product"],
    amount:            ["amount", "qty", "quantity", "stock", "currentqty", "currentstock"],
    category:          ["category", "cat", "group", "itemgroup", "type"],
    initial_quantity:  ["initialquantity", "initialqty", "startingqty", "openingstock"],
    optimal_inventory: ["optimalinventory", "optimal", "optqty", "targetstock"],
    restock_level:     ["restocklevel", "reorder", "reorderpoint", "minstock", "minimum"],
    unit_value:        ["unitvalue", "price", "cost", "unitcost", "unitprice", "value"],
    vendor_code:["vendorcode", "vendor", "suppliercode", "externalitemcode", "externalcode", "oldcode", "sku", "partno", "partnumber", "barcode"],
    abc_curve:         ["abccurve", "abc", "abcclass", "abcclassification", "curve"],
  };

  headers.forEach((h) => {
    const n = normalized(h);
    for (const [dbCol, aliases] of Object.entries(patterns)) {
      if (aliases.some((a) => n === a || n.includes(a))) {
        if (!mapping[dbCol]) mapping[dbCol] = h;
      }
    }
  });

  return mapping as Record<DbColumnKey, string>;
}

function padNumber(n: number, digits: number): string {
  return String(n).padStart(digits, "0");
}

function generateSku(prefix: string, index: number, startAt: number): string {
  const num = startAt + index;
  const digits = Math.max(5, String(startAt + 9999).length);
  return `${prefix.toUpperCase()}${padNumber(num, digits)}`;
}

function calcAbc(unitValue: number | null, amount: number): "A" | "B" | "C" {
  const totalValue = (unitValue ?? 0) * amount;
  if (totalValue >= 1000) return "A";
  if (totalValue >= 200) return "B";
  return "C";
}

// ─── Step indicator ───────────────────────────────────────────────────────────
const STEPS: { key: WizardStep; label: string }[] = [
  { key: "upload",    label: "Upload"    },
  { key: "map",       label: "Map"       },
  { key: "configure", label: "Configure" },
  { key: "preview",   label: "Preview"   },
  { key: "import",    label: "Import"    },
];

function StepIndicator({ current }: { current: WizardStep }) {
  const idx = STEPS.findIndex((s) => s.key === current);
  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {STEPS.map((step, i) => (
        <div key={step.key} className="flex items-center">
          <div className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors",
            i < idx  ? "bg-primary text-primary-foreground"
            : i === idx ? "bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-background"
            : "bg-muted text-muted-foreground"
          )}>
            {i < idx ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
          </div>
          <span className={cn(
            "hidden sm:block ml-1.5 mr-3 text-xs",
            i === idx ? "text-foreground font-medium" : "text-muted-foreground"
          )}>{step.label}</span>
          {i < STEPS.length - 1 && (
            <div className={cn("h-px w-6 sm:w-8 mr-1.5", i < idx ? "bg-primary" : "bg-border")} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function SetupWizard() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wizardStartTimeRef = useRef<number>(Date.now());
  const currentStepRef = useRef<WizardStep>("upload");
  const hasCompletedWizardRef = useRef(false);
  const hasTrackedAbandonmentRef = useRef(false);

  // Step
  const [step, setStep] = useState<WizardStep>("upload");

  useEffect(() => {
    currentStepRef.current = step;
  }, [step]);

  // Upload
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawRows, setRawRows] = useState<RawRow[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Map
  const [mapping, setMapping] = useState<Record<DbColumnKey, string>>({} as Record<DbColumnKey, string>);

  // Configure
  const [skuPrefix, setSkuPrefix] = useState("INV");
  const [skuStart, setSkuStart] = useState(1);
  const [autoAbc, setAutoAbc] = useState(true);

  // Preview / import
  const [previewItems, setPreviewItems] = useState<MappedItem[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState<{ success: number; failed: number } | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);

  // Track wizard opened
  useEffect(() => {
    trackWizardStepStarted(1, 'upload');
  }, []);

  // Track step changes
  useEffect(() => {
    const stepIndex = STEPS.findIndex(s => s.key === step);
    if (stepIndex > 0) {
      trackWizardStepCompleted(stepIndex, STEPS[stepIndex - 1].key);
    }
  }, [step]);

  // Track when import completes - use effect on importResult
  useEffect(() => {
    if (importResult) {
      const totalTime = Date.now() - wizardStartTimeRef.current;
      if (importResult.success > 0) {
        hasCompletedWizardRef.current = true;
        trackWizardCompleted({
          totalSteps: STEPS.length,
          totalTimeSpentMs: totalTime,
        });
        // Track items created
        trackItemCreated({
          itemCount: importResult.success,
          hasImage: false,
        });
      }
    }
  }, [importResult]);

  useEffect(() => {
    const captureWizardAbandonment = () => {
      if (hasCompletedWizardRef.current || hasTrackedAbandonmentRef.current) return;
      hasTrackedAbandonmentRef.current = true;

      const stepIndex = STEPS.findIndex((currentStep) => currentStep.key === currentStepRef.current);
      trackWizardAbandoned({
        lastCompletedStep: Math.max(0, stepIndex),
        totalTimeSpentMs: Date.now() - wizardStartTimeRef.current,
      });
    };

    const handleBeforeUnload = () => {
      captureWizardAbandonment();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      captureWizardAbandonment();
    };
  }, []);

  // ── File parsing ──────────────────────────────────────────────────────────
  const parseFile = useCallback((file: File) => {
    setUploadError(null);
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["csv", "xlsx", "xls"].includes(ext ?? "")) {
      setUploadError("Only CSV, XLSX, and XLS files are supported.");
      return;
    }

    const reader = new FileReader();

    reader.onload = async (e) => {
      try {
        const data = e.target?.result;
        let json: RawRow[];
        let hdrs: string[];

        if (ext === "csv") {
          // ── CSV: use inline parser ──────────────────────────────────────
          const rows = parseCSVText(data as string);
          if (rows.length === 0) { setUploadError("The file appears to be empty."); return; }
          hdrs = Object.keys(rows[0]);
          json = rows;
        } else {
          // ── XLSX/XLS: use ExcelJS ──────────────────────────────────────
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(data as ArrayBuffer);

          const worksheet = workbook.worksheets[0];
          if (!worksheet) { setUploadError("The file appears to be empty."); return; }

          // Extract headers from row 1
          hdrs = [];
          worksheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colIndex) => {
            hdrs[colIndex - 1] = String(cell.value ?? "");
          });
          hdrs = hdrs.filter(Boolean);

          // Extract data rows
          json = [];
          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;
            const obj: RawRow = {};
            row.eachCell({ includeEmpty: true }, (cell, colIndex) => {
              const header = hdrs[colIndex - 1];
              if (!header) return;
              const val = cell.value;
              if (val === null || val === undefined) {
                obj[header] = null;
              } else if (typeof val === "object" && "result" in val) {
                // Formula cell — use its computed result
                obj[header] = (val as ExcelJS.CellFormulaValue).result as string | number;
              } else if (typeof val === "object" && "richText" in val) {
                // Rich text cell
                obj[header] = (val as ExcelJS.CellRichTextValue).richText?.map((r) => r.text).join("") ?? null;
              } else if (val instanceof Date) {
                obj[header] = val.toISOString();
              } else {
                obj[header] = val as string | number;
              }
            });
            if (Object.values(obj).some((v) => v !== null)) json.push(obj);
          });
        }

        if (json.length === 0) { setUploadError("The file appears to be empty."); return; }

        setHeaders(hdrs);
        setRawRows(json);
        setFileName(file.name);
        setMapping(autoDetectMapping(hdrs));
        setStep("map");
      } catch {
        setUploadError("Could not read the file. Please make sure it's a valid CSV or Excel file.");
      }
    };

    if (ext === "csv") {
      reader.readAsText(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) parseFile(file);
  }, [parseFile]);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) parseFile(file);
  };

  // ── Build preview ─────────────────────────────────────────────────────────
  const buildPreview = () => {
    const items: MappedItem[] = rawRows.map((row, i) => {
      const errors: string[] = [];
      const get = (col: DbColumnKey): string | number | null => {
        const srcCol = mapping[col];
        if (!srcCol) return null;
        return row[srcCol] ?? null;
      };

      const description = String(get("description") ?? "").trim();
      if (!description) errors.push("Missing description");

      const amount = Number(get("amount") ?? 0);
      const unitValue = get("unit_value") !== null ? Number(get("unit_value")) : null;
      const initialQty = get("initial_quantity") !== null ? Number(get("initial_quantity")) : null;
      const optimalInv = get("optimal_inventory") !== null ? Number(get("optimal_inventory")) : null;
      const restockLvl = get("restock_level") !== null ? Number(get("restock_level")) : null;
      const vendorCode = get("vendor_code") !== null ? String(get("vendor_code")) : null;
      const cat = get("category") !== null ? String(get("category")) : null;

      let abcVal = get("abc_curve") !== null ? String(get("abc_curve")).toUpperCase() : null;
      if (abcVal && !["A", "B", "C"].includes(abcVal)) {
        errors.push(`Invalid ABC value: "${abcVal}" (must be A, B, or C)`);
        abcVal = null;
      }

      if (autoAbc || !abcVal) {
        abcVal = calcAbc(unitValue, amount);
      }

      return {
        _rowIndex: i + 1,
        _errors: errors,
        description,
        amount: isNaN(amount) ? 0 : amount,
        category: cat,
        initial_quantity: initialQty !== null && !isNaN(initialQty) ? initialQty : null,
        optimal_inventory: optimalInv !== null && !isNaN(optimalInv) ? optimalInv : null,
        restock_level: restockLvl !== null && !isNaN(restockLvl) ? restockLvl : null,
        unit_value: unitValue !== null && !isNaN(unitValue) ? unitValue : null,
        vendor_code: vendorCode,
        abc_curve: abcVal as "A" | "B" | "C" | null,
        item_code: generateSku(skuPrefix, i, skuStart),
      };
    });

    setPreviewItems(items);
    setStep("preview");
  };

  // ── Import ────────────────────────────────────────────────────────────────
  const handleImport = async () => {
    const validItems = previewItems.filter((i) => i._errors.length === 0);
    if (validItems.length === 0) return;

    try {
      const snapshot = await getPlanLimitsSnapshot();
      if (
        snapshot.maxItems !== null &&
        snapshot.currentItems + validItems.length > snapshot.maxItems
      ) {
        setImportResult({
          success: 0,
          failed: validItems.length,
        });
        setImportErrors([
          `Plan item limit reached. You can store up to ${snapshot.maxItems} items on your current plan. Upgrade to import more items.`,
        ]);
        setStep("import");
        return;
      }
    } catch {
      // Continue with server-enforced checks if plan lookup fails.
    }
    // Ensure a default location exists for imported items
    const { data: existingLocations } = await supabase
      .from("locations")
      .select("id")
      .limit(1);

    let defaultLocationId: string | null = existingLocations?.[0]?.id || null;

    if (!defaultLocationId) {
      const { data: newLoc, error: locError } = await supabase
        .from("locations")
        .insert({ name: "Main Warehouse", is_active: true })
        .select("id")
        .single();

      if (locError) {
        console.error("Failed to create default location:", locError);
      } else {
        defaultLocationId = newLoc.id;
      }
    }

    // Assign default location to items missing one
    if (defaultLocationId) {
      validItems = validItems.map((item) => ({
        ...item,
        location_id: item.location_id || defaultLocationId,
      }));
    }
    setIsImporting(true);
    setImportProgress(0);
    setImportErrors([]);

    const BATCH = 50;
    let successCount = 0;
    const errorMsgs: string[] = [];

    for (let i = 0; i < validItems.length; i += BATCH) {
      const batch = validItems.slice(i, i + BATCH).map(({ _rowIndex, _errors, ...item }) => item);

      const { error } = await supabase.from("items").insert(batch);

      if (error) {
        errorMsgs.push(`Batch ${Math.floor(i / BATCH) + 1}: ${error.message}`);
      } else {
        successCount += batch.length;
      }

      setImportProgress(Math.min(100, Math.round(((i + BATCH) / validItems.length) * 100)));
    }

    setImportResult({ success: successCount, failed: validItems.length - successCount });
    setImportErrors(errorMsgs);
    setIsImporting(false);
    setStep("import");
  };

  // ── Download template ─────────────────────────────────────────────────────
  const downloadTemplate = async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "IMStool";
    const sheet = workbook.addWorksheet("Template");

    const colLabels = DB_COLUMNS.map((c) => c.label);
    const headerRow = sheet.addRow(colLabels);
    headerRow.font = { bold: true };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0E0E0" } };
    headerRow.commit();

    sheet.addRow(["Widget A", 50, "Electronics", 50, 100, 20, 12.99, "OLD-001", "A"]);
    colLabels.forEach((label, i) => { sheet.getColumn(i + 1).width = Math.max(label.length + 4, 16); });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "inventory_import_template.xlsx";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-background industrial-grid">
      <div className="max-w-4xl mx-auto px-4 py-10">

        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary">
              <Package className="h-6 w-6 text-primary-foreground" />
            </div>
          </div>
          <h1 className="text-3xl font-bold gradient-text">Inventory Setup Wizard</h1>
          <p className="text-muted-foreground mt-1">
            Import your existing inventory, generate SKU codes, and classify items automatically.
          </p>
        </div>

        <StepIndicator current={step} />

        {/* ── Step: Upload ── */}
        {step === "upload" && (
          <Card>
            <CardHeader>
              <CardTitle>Upload Your Inventory File</CardTitle>
              <CardDescription>
                Accepts CSV (.csv) or Excel (.xlsx, .xls) files.
                Not sure about the format?{" "}
                <button type="button" onClick={() => downloadTemplate().catch(console.error)} className="text-primary underline cursor-pointer focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm">
                  Download the template
                </button>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-12 cursor-pointer transition-colors",
                  isDragging
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50 hover:bg-accent/30"
                )}
              >
                <FileSpreadsheet className={cn("h-12 w-12", isDragging ? "text-primary" : "text-muted-foreground")} />
                <div className="text-center">
                  <p className="font-medium">Drop your file here</p>
                  <p className="text-sm text-muted-foreground">or click to browse</p>
                </div>
                <Badge variant="secondary">CSV · XLSX · XLS</Badge>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={handleFileInput}
              />
              {uploadError && (
                <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-md p-3">
                  <XCircle className="h-4 w-4 shrink-0" />
                  {uploadError}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Step: Map columns ── */}
        {step === "map" && (
          <Card>
            <CardHeader>
              <CardTitle>Map Your Columns</CardTitle>
              <CardDescription>
                We auto-detected column mappings from <strong>{fileName}</strong> ({rawRows.length} rows).
                Adjust any mismatches below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {DB_COLUMNS.map((col) => (
                <div key={col.key} className="grid grid-cols-2 items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Label className="text-sm">{col.label}</Label>
                    {col.required && <Badge variant="destructive" className="text-xs py-0">Required</Badge>}
                  </div>
                  <Select
                    value={mapping[col.key] ?? "__none__"}
                    onValueChange={(v) =>
                      setMapping((prev) => ({ ...prev, [col.key]: v === "__none__" ? "" : v }))
                    }
                  >
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue placeholder="— not mapped —" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— not mapped —</SelectItem>
                      {headers.map((h) => (
                        <SelectItem key={h} value={h}>{h}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              <Separator className="my-4" />
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep("upload")}>
                  <ArrowLeft className="h-4 w-4 mr-1" /> Back
                </Button>
                <Button
                  onClick={() => setStep("configure")}
                  disabled={!mapping["description"]}
                >
                  Continue <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Step: Configure SKU ── */}
        {step === "configure" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings2 className="h-5 w-5 text-primary" /> SKU Configuration
              </CardTitle>
              <CardDescription>
                Set how internal SKU codes will be generated for your items.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="skuPrefix">SKU Prefix</Label>
                  <Input
                    id="skuPrefix"
                    value={skuPrefix}
                    onChange={(e) => setSkuPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    maxLength={8}
                    placeholder="INV"
                  />
                  <p className="text-xs text-muted-foreground">Letters and numbers only (max 8 chars)</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="skuStart">Starting Number</Label>
                  <Input
                    id="skuStart"
                    type="number"
                    min={1}
                    value={skuStart}
                    onChange={(e) => setSkuStart(Math.max(1, parseInt(e.target.value) || 1))}
                  />
                  <p className="text-xs text-muted-foreground">First item will be this number</p>
                </div>
              </div>

              {/* Preview */}
              <div className="rounded-lg bg-muted/50 p-4">
                <p className="text-xs text-muted-foreground mb-2">Preview (first 3 codes):</p>
                <div className="flex gap-2 flex-wrap">
                  {[0, 1, 2].map((i) => (
                    <Badge key={i} variant="secondary" className="font-mono">
                      {generateSku(skuPrefix || "INV", i, skuStart)}
                    </Badge>
                  ))}
                </div>
              </div>

              <Separator />

              {/* ABC auto-calculation */}
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Auto-calculate ABC Classification</Label>
                  <p className="text-xs text-muted-foreground">
                    Overrides any ABC values in your file.
                    Calculated from unit value × quantity (A ≥ $1,000 · B ≥ $200 · C &lt; $200).
                  </p>
                </div>
                <Switch checked={autoAbc} onCheckedChange={setAutoAbc} />
              </div>

              <Separator />
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep("map")}>
                  <ArrowLeft className="h-4 w-4 mr-1" /> Back
                </Button>
                <Button onClick={buildPreview}>
                  <Eye className="h-4 w-4 mr-1" /> Preview Data
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Step: Preview ── */}
        {step === "preview" && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Eye className="h-5 w-5 text-primary" /> Data Preview
                    </CardTitle>
                    <CardDescription>
                      Showing {previewItems.length} items.{" "}
                      {previewItems.filter((i) => i._errors.length > 0).length > 0 && (
                        <span className="text-destructive font-medium">
                          {previewItems.filter((i) => i._errors.length > 0).length} rows have errors and will be skipped.
                        </span>
                      )}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Badge variant="secondary">{previewItems.filter((i) => i._errors.length === 0).length} valid</Badge>
                    {previewItems.filter((i) => i._errors.length > 0).length > 0 && (
                      <Badge variant="destructive">{previewItems.filter((i) => i._errors.length > 0).length} errors</Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">#</th>
                        <th className="px-3 py-2 text-left">SKU</th>
                        <th className="px-3 py-2 text-left">Description</th>
                        <th className="px-3 py-2 text-left">Qty</th>
                        <th className="px-3 py-2 text-left">Unit Value</th>
                        <th className="px-3 py-2 text-left">ABC</th>
                        <th className="px-3 py-2 text-left">Category</th>
                        <th className="px-3 py-2 text-left">Vendor Code</th>
                        <th className="px-3 py-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewItems.slice(0, 100).map((item) => (
                        <tr
                          key={item._rowIndex}
                          className={cn(
                            "border-t",
                            item._errors.length > 0 ? "bg-destructive/5" : "hover:bg-muted/30"
                          )}
                        >
                          <td className="px-3 py-1.5 text-muted-foreground">{item._rowIndex}</td>
                          <td className="px-3 py-1.5 font-mono font-medium text-primary">{item.item_code}</td>
                          <td className="px-3 py-1.5 max-w-[180px] truncate">{item.description || "—"}</td>
                          <td className="px-3 py-1.5">{item.amount}</td>
                          <td className="px-3 py-1.5">{item.unit_value != null ? `$${item.unit_value}` : "—"}</td>
                          <td className="px-3 py-1.5">
                            {item.abc_curve && (
                              <Badge
                                variant="secondary"
                                className={cn(
                                  "text-xs",
                                  item.abc_curve === "A" && "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                                  item.abc_curve === "B" && "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
                                  item.abc_curve === "C" && "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                                )}
                              >
                                {item.abc_curve}
                              </Badge>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">{item.category ?? "—"}</td>
                          <td className="px-3 py-1.5 text-muted-foreground font-mono text-xs">{item.vendor_code ?? "—"}</td>
                          <td className="px-3 py-1.5">
                            {item._errors.length > 0 ? (
                              <div className="flex items-center gap-1 text-destructive">
                                <XCircle className="h-3.5 w-3.5" />
                                <span className="text-xs">{item._errors[0]}</span>
                              </div>
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {previewItems.length > 100 && (
                    <p className="text-center text-xs text-muted-foreground py-3">
                      Showing first 100 of {previewItems.length} rows
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep("configure")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Back
              </Button>
              <Button
                onClick={handleImport}
                disabled={previewItems.filter((i) => i._errors.length === 0).length === 0}
              >
                Import {previewItems.filter((i) => i._errors.length === 0).length} Items
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* ── Step: Import result ── */}
        {step === "import" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {isImporting ? (
                  <><Loader2 className="h-5 w-5 animate-spin text-primary" /> Importing...</>
                ) : importResult?.failed === 0 ? (
                  <><CheckCircle2 className="h-5 w-5 text-green-500" /> Import Complete!</>
                ) : (
                  <><AlertTriangle className="h-5 w-5 text-amber-500" /> Import Finished with Errors</>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {isImporting && (
                <div className="space-y-2">
                  <Progress value={importProgress} />
                  <p className="text-sm text-muted-foreground text-center">{importProgress}% complete</p>
                </div>
              )}

              {!isImporting && importResult && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="rounded-lg border bg-green-50 dark:bg-green-900/20 p-4 text-center">
                      <p className="text-3xl font-bold text-green-600 dark:text-green-400">{importResult.success}</p>
                      <p className="text-sm text-muted-foreground mt-1">Items imported successfully</p>
                    </div>
                    <div className={cn(
                      "rounded-lg border p-4 text-center",
                      importResult.failed > 0 ? "bg-red-50 dark:bg-red-900/20" : "bg-muted"
                    )}>
                      <p className={cn(
                        "text-3xl font-bold",
                        importResult.failed > 0 ? "text-destructive" : "text-muted-foreground"
                      )}>{importResult.failed}</p>
                      <p className="text-sm text-muted-foreground mt-1">Failed</p>
                    </div>
                  </div>

                  {importErrors.length > 0 && (
                    <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 space-y-1">
                      <p className="text-xs font-medium text-destructive">Errors:</p>
                      {importErrors.map((e, i) => (
                        <p key={i} className="text-xs text-destructive/80">{e}</p>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-3">
                    <Button className="flex-1" onClick={() => navigate("/manage")}>
                      <Package className="h-4 w-4 mr-1" /> View Inventory
                    </Button>
                    <Button variant="outline" onClick={() => {
                      setStep("upload");
                      setFileName(null);
                      setRawRows([]);
                      setHeaders([]);
                      setImportResult(null);
                      setPreviewItems([]);
                    }}>
                      <RotateCcw className="h-4 w-4 mr-1" /> Import Another
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

      </div>
    </div>
  );
}
