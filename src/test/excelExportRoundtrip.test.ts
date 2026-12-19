import { Buffer } from "buffer";
import ExcelJS from "exceljs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportDashboardInventoryToExcel, exportLogsToExcel } from "@/lib/exportExcel";
import type { Item, TransactionLog } from "@/types/inventory";

/**
 * Runs an export and returns the .xlsx bytes it hands to the browser download,
 * plus the filename it would have saved as. The download goes through a Blob,
 * so the test intercepts createObjectURL and the anchor click instead of
 * changing the export code.
 */
async function captureExport(run: () => Promise<void>) {
  const blobs: Blob[] = [];
  const downloads: string[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource) => {
    blobs.push(blob as Blob);
    return "blob:excel-roundtrip";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  await run();
  expect(blobs).toHaveLength(1);
  const bytes = Buffer.from(await blobs[0].arrayBuffer());
  return { bytes, filename: downloads[0] };
}

// The test builds its bytes with the `buffer` polyfill, whose declarations
// diverge from Node's Buffer that exceljs declares (only in the
// slice()[Symbol.toStringTag] variance).
async function loadSheet(bytes: Buffer, sheetName: string) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet)
    throw new Error(
      `sheet "${sheetName}" missing; found: ${workbook.worksheets.map((w) => w.name).join(", ")}`,
    );
  return sheet;
}

/** Cell values of one row, left to right, for the first `count` columns. */
function rowValues(sheet: ExcelJS.Worksheet, rowNumber: number, count: number) {
  return Array.from({ length: count }, (_, i) => sheet.getRow(rowNumber).getCell(i + 1).value);
}

function item(overrides: Partial<Item>): Item {
  return {
    item_code: "HX-100",
    vendor_code: "AC-9",
    vendor_id: "vendor-acme",
    category: "Fasteners",
    description: "Hex bolt",
    amount: 3,
    initial_quantity: 60,
    restock_level: 0,
    abc_curve: "A",
    optimal_inventory: 50,
    unit_value: 2,
    created_at: "2026-01-01T00:00:00.000Z",
    reorder_point: null,
    location_id: null,
    updated_at: "2026-01-01T00:00:00.000Z",
    vendors: { id: "vendor-acme", name: "Acme", contact_info: null },
    ...overrides,
  } as Item;
}

function log(overrides: Partial<TransactionLog>): TransactionLog {
  return {
    id: "log-1",
    user_id: "user-1",
    project_id: "project-1",
    item_code: "HX-100",
    quantity: 1,
    transaction_type: "checkout",
    entry_type: "checkout",
    created_at: new Date(2026, 0, 5, 9, 4, 7).toISOString(),
    profile: { id: "user-1", full_name: "Ana" },
    projects: {
      project_id: "project-1",
      project_name: "Alpha",
      is_active: true,
      created_at: "",
      updated_at: "",
    },
    items: item({}),
    ...overrides,
  };
}

const LOG_HEADER = [
  "Transaction ID",
  "Date",
  "Time",
  "Item Code",
  "Vendor Name",
  "Vendor Code",
  "Description",
  "Category",
  "Quantity",
  "Unit Value",
  "Total Value",
  "ABC Curve",
  "Person",
  "Project",
  "Type",
];

const INVENTORY_HEADER = [
  "Code",
  "Vendor Name",
  "Vendor Code",
  "Description",
  "Category",
  "ABC",
  "Qty",
  "Initial",
  "Optimal",
  "TT Value",
  "Status",
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("exportLogsToExcel round-trip", () => {
  const logs: TransactionLog[] = [
    log({
      id: "log-checkout",
      quantity: 3,
      items: item({ unit_value: 12.5, abc_curve: "A" }),
    }),
    log({
      id: "log-return",
      entry_type: "return",
      transaction_type: "restock",
      quantity: 2,
      item_code: "PL-200",
      profile: null,
      projects: {
        project_id: "project-2",
        project_name: "Beta",
        is_active: true,
        created_at: "",
        updated_at: "",
      },
      items: item({
        item_code: "PL-200",
        description: "Plate",
        category: "Steel",
        vendors: null,
        vendor_code: null,
        unit_value: 4,
        abc_curve: "B",
      }),
    }),
    log({
      id: "log-adjustment",
      entry_type: "adjustment_in",
      transaction_type: "restock",
      quantity: 4,
      projects: null,
      items: item({ unit_value: 2.5, abc_curve: "C" }),
    }),
  ];

  it("writes a Transactions sheet with the exact 15-column header and the project label", async () => {
    const { bytes, filename } = await captureExport(() =>
      exportLogsToExcel(logs, "transaction_logs", "Site"),
    );
    const sheet = await loadSheet(bytes, "Transactions");

    expect(filename).toMatch(/^transaction_logs_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.xlsx$/);
    expect(rowValues(sheet, 1, 15)).toEqual([...LOG_HEADER.slice(0, 13), "Site", "Type"]);
  });

  it("writes one data row per input log with values taken from that log", async () => {
    const { bytes } = await captureExport(() => exportLogsToExcel(logs, "transaction_logs"));
    const sheet = await loadSheet(bytes, "Transactions");

    expect(sheet.rowCount).toBe(logs.length + 1);

    // Checkout: 3 × 12.5 = 37.5 total, labelled Output, named person and project.
    expect(rowValues(sheet, 2, 15)).toEqual([
      "log-checkout",
      "2026-01-05",
      "09:04:07",
      "HX-100",
      "Acme",
      "AC-9",
      "Hex bolt",
      "Fasteners",
      3,
      12.5,
      37.5,
      "A",
      "Ana",
      "Alpha",
      "Output",
    ]);

    // Return: 2 × 4 = 8, labelled Return, no profile → Unknown, no vendor → blank.
    expect(rowValues(sheet, 3, 15)).toEqual([
      "log-return",
      "2026-01-05",
      "09:04:07",
      "PL-200",
      "",
      "",
      "Plate",
      "Steel",
      2,
      4,
      8,
      "B",
      "Unknown",
      "Beta",
      "Return",
    ]);

    // Correction: 4 × 2.5 = 10, labelled Adjustment (not Input), no project → Unknown.
    expect(rowValues(sheet, 4, 15)).toEqual([
      "log-adjustment",
      "2026-01-05",
      "09:04:07",
      "HX-100",
      "Acme",
      "AC-9",
      "Hex bolt",
      "Fasteners",
      4,
      2.5,
      10,
      "C",
      "Ana",
      "Unknown",
      "Adjustment",
    ]);
  });
});

describe("exportDashboardInventoryToExcel round-trip", () => {
  const items: Item[] = [
    // 3 ≤ ceil(50 × 10%) = 5 → Low Stock (≤5); TT 3 × 2 = 6.
    item({
      item_code: "HX-100",
      amount: 3,
      optimal_inventory: 50,
      unit_value: 2,
      abc_curve: "A",
      initial_quantity: 60,
    }),
    // Zero on hand → Out of Stock; no vendor and empty category render as "-".
    item({
      item_code: "PL-200",
      amount: 0,
      optimal_inventory: 10,
      unit_value: 9,
      abc_curve: "C",
      initial_quantity: 7,
      vendors: null,
      vendor_code: null,
      category: "",
      description: "Plate",
    }),
    // 80 > optimal 40 → Overstock; TT 80 × 1.5 = 120.
    item({
      item_code: "WS-300",
      amount: 80,
      optimal_inventory: 40,
      unit_value: 1.5,
      abc_curve: "B",
      initial_quantity: 0,
    }),
    // 20 > ceil(40 × 15%) = 6 and ≤ 40 → In Stock; TT 20 × 1.5 = 30.
    item({
      item_code: "GR-400",
      amount: 20,
      optimal_inventory: 40,
      unit_value: 1.5,
      abc_curve: "B",
      initial_quantity: 0,
    }),
  ];
  const thresholds = { A: 10, B: 15, C: 20 };

  it("writes an Inventory sheet with the exact 11-column header", async () => {
    const { bytes, filename } = await captureExport(() => exportDashboardInventoryToExcel(items, thresholds));
    const sheet = await loadSheet(bytes, "Inventory");

    expect(filename).toMatch(/^inventory_dashboard_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.xlsx$/);
    expect(rowValues(sheet, 1, 11)).toEqual(INVENTORY_HEADER);
  });

  it("writes one row per item with quantities, totals and status computed from the thresholds", async () => {
    const { bytes } = await captureExport(() => exportDashboardInventoryToExcel(items, thresholds));
    const sheet = await loadSheet(bytes, "Inventory");

    expect(sheet.rowCount).toBe(items.length + 1);

    expect(rowValues(sheet, 2, 11)).toEqual([
      "HX-100",
      "Acme",
      "AC-9",
      "Hex bolt",
      "Fasteners",
      "A",
      3,
      60,
      50,
      6,
      "Low Stock (≤5)",
    ]);
    expect(rowValues(sheet, 3, 11)).toEqual([
      "PL-200",
      "-",
      "-",
      "Plate",
      "-",
      "C",
      0,
      7,
      10,
      0,
      "Out of Stock",
    ]);
    expect(rowValues(sheet, 4, 11)).toEqual([
      "WS-300",
      "Acme",
      "AC-9",
      "Hex bolt",
      "Fasteners",
      "B",
      80,
      0,
      40,
      120,
      "Overstock",
    ]);
    expect(rowValues(sheet, 5, 11)).toEqual([
      "GR-400",
      "Acme",
      "AC-9",
      "Hex bolt",
      "Fasteners",
      "B",
      20,
      0,
      40,
      30,
      "In Stock",
    ]);
  });
});
