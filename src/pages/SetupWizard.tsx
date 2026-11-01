import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ExcelJS from "exceljs";
import {
  Upload, FileSpreadsheet, ArrowRight, ArrowLeft,
  CheckCircle2, XCircle, AlertTriangle,
  Settings2, Eye, Download, RotateCcw, Package
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Button, Card, TextInput, Text, Badge, Progress, Divider,
  Select, Switch, Group, Stack, Box, ThemeIcon, Paper, Loader
} from "@mantine/core";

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
  { key: "vendor_code",       label: "Vendor Code",         required: false, type: "string"  },
  { key: "abc_curve",         label: "ABC Classification",  required: false, type: "abc"     },
  { key: "location_id",       label: "Location ID",         required: false, type: "string"  },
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
    vendor_code:       ["vendorcode", "vendor", "suppliercode", "externalitemcode", "externalcode", "oldcode", "sku", "partno", "partnumber", "barcode"],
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
    <Group justify="center" gap={0} mb="xl">
      {STEPS.map((step, i) => (
        <Group key={step.key} gap={0} align="center">
          <ThemeIcon
            size={32}
            radius="xl"
            variant={i <= idx ? "filled" : "light"}
            color={i <= idx ? "blue" : "gray"}
            style={{ flexShrink: 0 }}
          >
            {i < idx ? <CheckCircle2 size={16} /> : <Text size="xs" fw={700}>{i + 1}</Text>}
          </ThemeIcon>
          <Text
            size="xs"
            fw={i === idx ? 500 : 400}
            c={i === idx ? "dimmed" : "dimmed"}
            ml={4}
            mr={12}
            display={{ base: "none", sm: "block" }}
          >
            {step.label}
          </Text>
          {i < STEPS.length - 1 && (
            <Box
              style={{ height: 1, width: 24, flexShrink: 0 }}
              bg={i < idx ? "blue" : "gray.3"}
              mr={6}
            />
          )}
        </Group>
      ))}
    </Group>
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
  }, []);

  // Track step changes
  useEffect(() => {
    const stepIndex = STEPS.findIndex(s => s.key === step);
    if (stepIndex > 0) {
    }
  }, [step]);

  // Track when import completes - use effect on importResult
  useEffect(() => {
    if (importResult) {
      const totalTime = Date.now() - wizardStartTimeRef.current;
      if (importResult.success > 0) {
        hasCompletedWizardRef.current = true;
      }
    }
  }, [importResult]);

  useEffect(() => {
    const captureWizardAbandonment = () => {
      if (hasCompletedWizardRef.current || hasTrackedAbandonmentRef.current) return;
      hasTrackedAbandonmentRef.current = true;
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
          const rows = parseCSVText(data as string);
          if (rows.length === 0) { setUploadError("The file appears to be empty."); return; }
          hdrs = Object.keys(rows[0]);
          json = rows;
        } else {
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(data as ArrayBuffer);

          const worksheet = workbook.worksheets[0];
          if (!worksheet) { setUploadError("The file appears to be empty."); return; }

          hdrs = [];
          worksheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colIndex) => {
            hdrs[colIndex - 1] = String(cell.value ?? "");
          });
          hdrs = hdrs.filter(Boolean);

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
                obj[header] = (val as ExcelJS.CellFormulaValue).result as string | number;
              } else if (typeof val === "object" && "richText" in val) {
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
      // Plan limit check removed — open source, no tiers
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
    let processedItems = validItems;
    if (defaultLocationId) {
      processedItems = validItems.map((item) => ({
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

    for (let i = 0; i < processedItems.length; i += BATCH) {
      const batch = processedItems.slice(i, i + BATCH).map(({ _rowIndex, _errors, ...item }) => item);

      const { error } = await supabase.from("items").insert(batch);

      if (error) {
        errorMsgs.push(`Batch ${Math.floor(i / BATCH) + 1}: ${error.message}`);
      } else {
        successCount += batch.length;
      }

      setImportProgress(Math.min(100, Math.round(((i + BATCH) / processedItems.length) * 100)));
    }

    setImportResult({ success: successCount, failed: processedItems.length - successCount });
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
    <Box style={{ minHeight: "100vh" }}>
      <Box maw={800} mx="auto" px="md" py={40}>

        {/* Header */}
        <Stack align="center" mb="xl" ta="center">
          <ThemeIcon size={48} radius="md" variant="filled" color="blue">
            <Package size={24} />
          </ThemeIcon>
          <Text size="xl" fw={700}>Inventory Setup Wizard</Text>
          <Text c="dimmed" mt={4}>
            Import your existing inventory, generate SKU codes, and classify items automatically.
          </Text>
        </Stack>

        <StepIndicator current={step} />

        {/* ── Step: Upload ── */}
        {step === "upload" && (
          <Card withBorder shadow="sm" p="lg" radius="md">
            <Stack gap="md">
              <div>
                <Text size="lg" fw={600}>Upload Your Inventory File</Text>
                <Text size="sm" c="dimmed" mt={4}>
                  Accepts CSV (.csv) or Excel (.xlsx, .xls) files.
                  Not sure about the format?{" "}
                  <Text
                    component="button"
                    type="button"
                    onClick={() => downloadTemplate().catch(console.error)}
                    c="blue"
                    td="underline"
                    style={{ cursor: "pointer", border: "none", background: "none", padding: 0, font: "inherit" }}
                    size="sm"
                  >
                    Download the template
                  </Text>.
                </Text>
              </div>

              <Paper
                withBorder
                p="xl"
                radius="md"
                style={{
                  borderStyle: "dashed",
                  borderWidth: 2,
                  cursor: "pointer",
                  borderColor: isDragging ? "var(--mantine-color-blue-filled)" : undefined,
                  backgroundColor: isDragging ? "var(--mantine-color-blue-light)" : undefined,
                }}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <Stack align="center" gap="sm">
                  <FileSpreadsheet size={48} color={isDragging ? "var(--mantine-color-blue-filled)" : "var(--mantine-color-dimmed)"} />
                  <div style={{ textAlign: "center" }}>
                    <Text fw={500}>Drop your file here</Text>
                    <Text size="sm" c="dimmed">or click to browse</Text>
                  </div>
                  <Badge variant="light" color="gray">CSV · XLSX · XLS</Badge>
                </Stack>
              </Paper>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                style={{ display: "none" }}
                onChange={handleFileInput}
              />

              {uploadError && (
                <Paper bg="red.0" p="sm" radius="sm" withBorder>
                  <Group gap="xs" align="center">
                    <XCircle size={16} color="var(--mantine-color-red-filled)" />
                    <Text size="sm" c="red">{uploadError}</Text>
                  </Group>
                </Paper>
              )}
            </Stack>
          </Card>
        )}

        {/* ── Step: Map columns ── */}
        {step === "map" && (
          <Card withBorder shadow="sm" p="lg" radius="md">
            <Stack gap="md">
              <div>
                <Text size="lg" fw={600}>Map Your Columns</Text>
                <Text size="sm" c="dimmed" mt={4}>
                  We auto-detected column mappings from <strong>{fileName}</strong> ({rawRows.length} rows).
                  Adjust any mismatches below.
                </Text>
              </div>

              <Stack gap="sm">
                {DB_COLUMNS.map((col) => (
                  <Group key={col.key} justify="space-between" align="center" wrap="nowrap">
                    <Group gap="xs" align="center">
                      <Text size="sm" fw={500}>{col.label}</Text>
                      {col.required && <Badge color="red" variant="light" size="xs">Required</Badge>}
                    </Group>
                    <Select
                      value={mapping[col.key] ?? "__none__"}
                      onChange={(v) =>
                        setMapping((prev) => ({ ...prev, [col.key]: v === "__none__" ? "" : (v ?? "") }))
                      }
                      data={[
                        { value: "__none__", label: "— not mapped —" },
                        ...headers.map((h) => ({ value: h, label: h })),
                      ]}
                      size="xs"
                      w={220}
                    />
                  </Group>
                ))}
              </Stack>

              <Divider my="sm" />

              <Group justify="space-between">
                <Button variant="outline" leftSection={<ArrowLeft size={16} />} onClick={() => setStep("upload")}>
                  Back
                </Button>
                <Button
                  rightSection={<ArrowRight size={16} />}
                  onClick={() => setStep("configure")}
                  disabled={!mapping["description"]}
                >
                  Continue
                </Button>
              </Group>
            </Stack>
          </Card>
        )}

        {/* ── Step: Configure SKU ── */}
        {step === "configure" && (
          <Card withBorder shadow="sm" p="lg" radius="md">
            <Stack gap="lg">
              <div>
                <Group gap="xs" align="center">
                  <Settings2 size={20} color="var(--mantine-color-blue-filled)" />
                  <Text size="lg" fw={600}>SKU Configuration</Text>
                </Group>
                <Text size="sm" c="dimmed" mt={4}>
                  Set how internal SKU codes will be generated for your items.
                </Text>
              </div>

              <Group grow gap="lg">
                <TextInput
                  label="SKU Prefix"
                  value={skuPrefix}
                  onChange={(e) => setSkuPrefix(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  maxLength={8}
                  placeholder="INV"
                  description="Letters and numbers only (max 8 chars)"
                />
                <TextInput
                  label="Starting Number"
                  type="number"
                  min={1}
                  value={skuStart}
                  onChange={(e) => setSkuStart(Math.max(1, parseInt(e.currentTarget.value) || 1))}
                  description="First item will be this number"
                />
              </Group>

              {/* Preview */}
              <Paper bg="gray.0" p="md" radius="sm">
                <Text size="xs" c="dimmed" mb="xs">Preview (first 3 codes):</Text>
                <Group gap="xs" wrap="wrap">
                  {[0, 1, 2].map((i) => (
                    <Badge key={i} variant="light" color="gray" style={{ fontFamily: "monospace" }}>
                      {generateSku(skuPrefix || "INV", i, skuStart)}
                    </Badge>
                  ))}
                </Group>
              </Paper>

              <Divider />

              {/* ABC auto-calculation */}
              <Paper withBorder p="md" radius="sm">
                <Group justify="space-between" align="center" wrap="nowrap">
                  <div>
                    <Text size="sm" fw={500}>Auto-calculate ABC Classification</Text>
                    <Text size="xs" c="dimmed" mt={2}>
                      Overrides any ABC values in your file.
                      Calculated from unit value × quantity (A ≥ $1,000 · B ≥ $200 · C &lt; $200).
                    </Text>
                  </div>
                  <Switch checked={autoAbc} onChange={(e) => setAutoAbc(e.currentTarget.checked)} />
                </Group>
              </Paper>

              <Divider />

              <Group justify="space-between">
                <Button variant="outline" leftSection={<ArrowLeft size={16} />} onClick={() => setStep("map")}>
                  Back
                </Button>
                <Button leftSection={<Eye size={16} />} onClick={buildPreview}>
                  Preview Data
                </Button>
              </Group>
            </Stack>
          </Card>
        )}

        {/* ── Step: Preview ── */}
        {step === "preview" && (
          <Stack gap="md">
            <Card withBorder shadow="sm" p="lg" radius="md">
              <Stack gap="md">
                <Group justify="space-between" align="flex-start" wrap="wrap">
                  <div>
                    <Group gap="xs" align="center">
                      <Eye size={20} color="var(--mantine-color-blue-filled)" />
                      <Text size="lg" fw={600}>Data Preview</Text>
                    </Group>
                    <Text size="sm" c="dimmed" mt={4}>
                      Showing {previewItems.length} items.{" "}
                      {previewItems.filter((i) => i._errors.length > 0).length > 0 && (
                        <Text component="span" c="red" fw={500} size="sm">
                          {previewItems.filter((i) => i._errors.length > 0).length} rows have errors and will be skipped.
                        </Text>
                      )}
                    </Text>
                  </div>
                  <Group gap="xs">
                    <Badge variant="light" color="green">{previewItems.filter((i) => i._errors.length === 0).length} valid</Badge>
                    {previewItems.filter((i) => i._errors.length > 0).length > 0 && (
                      <Badge variant="light" color="red">{previewItems.filter((i) => i._errors.length > 0).length} errors</Badge>
                    )}
                  </Group>
                </Group>

                <Box style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                    <thead style={{ backgroundColor: "var(--mantine-color-gray-0)", color: "var(--mantine-color-dimmed)" }}>
                      <tr>
                        {["#", "SKU", "Description", "Qty", "Unit Value", "ABC", "Category", "Vendor Code", "Status"].map((h) => (
                          <th key={h} style={{ padding: "8px 12px", textAlign: "left", borderBottom: "1px solid var(--mantine-color-default-border)" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewItems.slice(0, 100).map((item) => (
                        <tr
                          key={item._rowIndex}
                          style={{
                            borderTop: "1px solid var(--mantine-color-default-border)",
                            backgroundColor: item._errors.length > 0 ? "var(--mantine-color-red-0)" : undefined,
                          }}
                        >
                          <td style={{ padding: "6px 12px", color: "var(--mantine-color-dimmed)" }}>{item._rowIndex}</td>
                          <td style={{ padding: "6px 12px", fontFamily: "monospace", fontWeight: 500, color: "var(--mantine-color-blue-filled)" }}>{item.item_code}</td>
                          <td style={{ padding: "6px 12px", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.description || "—"}</td>
                          <td style={{ padding: "6px 12px" }}>{item.amount}</td>
                          <td style={{ padding: "6px 12px" }}>{item.unit_value != null ? `$${item.unit_value}` : "—"}</td>
                          <td style={{ padding: "6px 12px" }}>
                            {item.abc_curve && (
                              <Badge
                                variant="light"
                                size="xs"
                                color={item.abc_curve === "A" ? "green" : item.abc_curve === "B" ? "yellow" : "gray"}
                              >
                                {item.abc_curve}
                              </Badge>
                            )}
                          </td>
                          <td style={{ padding: "6px 12px", color: "var(--mantine-color-dimmed)" }}>{item.category ?? "—"}</td>
                          <td style={{ padding: "6px 12px", color: "var(--mantine-color-dimmed)", fontFamily: "monospace", fontSize: 11 }}>{item.vendor_code ?? "—"}</td>
                          <td style={{ padding: "6px 12px" }}>
                            {item._errors.length > 0 ? (
                              <Group gap={4} align="center">
                                <XCircle size={14} color="var(--mantine-color-red-filled)" />
                                <Text size="xs" c="red">{item._errors[0]}</Text>
                              </Group>
                            ) : (
                              <CheckCircle2 size={14} color="var(--mantine-color-green-filled)" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {previewItems.length > 100 && (
                    <Text ta="center" size="xs" c="dimmed" py="sm">
                      Showing first 100 of {previewItems.length} rows
                    </Text>
                  )}
                </Box>
              </Stack>
            </Card>

            <Group justify="space-between">
              <Button variant="outline" leftSection={<ArrowLeft size={16} />} onClick={() => setStep("configure")}>
                Back
              </Button>
              <Button
                rightSection={<ArrowRight size={16} />}
                onClick={handleImport}
                disabled={previewItems.filter((i) => i._errors.length === 0).length === 0}
              >
                Import {previewItems.filter((i) => i._errors.length === 0).length} Items
              </Button>
            </Group>
          </Stack>
        )}

        {/* ── Step: Import result ── */}
        {step === "import" && (
          <Card withBorder shadow="sm" p="lg" radius="md">
            <Stack gap="lg">
              <Group gap="xs" align="center">
                {isImporting ? (
                  <>
                    <Loader size={20} color="blue" />
                    <Text size="lg" fw={600}>Importing...</Text>
                  </>
                ) : importResult?.failed === 0 ? (
                  <>
                    <CheckCircle2 size={20} color="var(--mantine-color-green-filled)" />
                    <Text size="lg" fw={600}>Import Complete!</Text>
                  </>
                ) : (
                  <>
                    <AlertTriangle size={20} color="var(--mantine-color-orange-filled)" />
                    <Text size="lg" fw={600}>Import Finished with Errors</Text>
                  </>
                )}
              </Group>

              {isImporting && (
                <Stack gap="xs">
                  <Progress value={importProgress} animated />
                  <Text size="sm" c="dimmed" ta="center">{importProgress}% complete</Text>
                </Stack>
              )}

              {!isImporting && importResult && (
                <>
                  <Group grow gap="md">
                    <Paper withBorder p="md" radius="sm" bg="green.0" ta="center">
                      <Text size="32px" fw={700} c="green">{importResult.success}</Text>
                      <Text size="sm" c="dimmed" mt={4}>Items imported successfully</Text>
                    </Paper>
                    <Paper
                      withBorder
                      p="md"
                      radius="sm"
                      bg={importResult.failed > 0 ? "red.0" : "gray.0"}
                      ta="center"
                    >
                      <Text
                        size="32px"
                        fw={700}
                        c={importResult.failed > 0 ? "red" : "dimmed"}
                      >{importResult.failed}</Text>
                      <Text size="sm" c="dimmed" mt={4}>Failed</Text>
                    </Paper>
                  </Group>

                  {importErrors.length > 0 && (
                    <Paper bg="red.0" p="sm" radius="sm" withBorder>
                      <Stack gap={4}>
                        <Text size="xs" fw={500} c="red">Errors:</Text>
                        {importErrors.map((e, i) => (
                          <Text key={i} size="xs" c="red" opacity={0.8}>{e}</Text>
                        ))}
                      </Stack>
                    </Paper>
                  )}

                  <Group gap="sm">
                    <Button fullWidth leftSection={<Package size={16} />} onClick={() => navigate("/manage")}>
                      View Inventory
                    </Button>
                    <Button
                      fullWidth
                      variant="outline"
                      leftSection={<RotateCcw size={16} />}
                      onClick={() => {
                        setStep("upload");
                        setFileName(null);
                        setRawRows([]);
                        setHeaders([]);
                        setImportResult(null);
                        setPreviewItems([]);
                      }}
                    >
                      Import Another
                    </Button>
                  </Group>
                </>
              )}
            </Stack>
          </Card>
        )}

      </Box>
    </Box>
  );
}