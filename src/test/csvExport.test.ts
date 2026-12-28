import { afterEach, describe, expect, it, vi } from "vitest";
import { exportDashboardInventoryToCsv, exportLogsToCsv } from "@/lib/exportCsv";
import type { Item, TransactionLog } from "@/types/inventory";

/** Runs an export and returns the file it hands to the browser download. */
async function captureExport(run: () => void) {
  const blobs: Blob[] = [];
  const downloads: string[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource) => {
    blobs.push(blob as Blob);
    return "blob:csv";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  run();
  expect(blobs).toHaveLength(1);
  const bytes = new Uint8Array(await blobs[0].arrayBuffer());
  return { bytes, lines: new TextDecoder().decode(bytes).split("\r\n"), filename: downloads[0] };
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe("exportLogsToCsv", () => {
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

  it("writes a UTF-8 file with a header, the project label and one line per log", async () => {
    const { bytes, lines, filename } = await captureExport(() => exportLogsToCsv(logs, "transaction_logs", "Site"));

    expect(filename).toMatch(/^transaction_logs_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.csv$/);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(lines).toEqual([
      '"Transaction ID","Date","Time","Item Code","Vendor Name","Vendor Code","Description","Category","Quantity","Unit Value","Total Value","ABC Curve","Person","Site","Type"',
      '"log-checkout","2026-01-05","09:04:07","HX-100","Acme","AC-9","Hex bolt","Fasteners",3,12.5,37.5,"A","Ana","Alpha","Output"',
      '"log-return","2026-01-05","09:04:07","PL-200","","","Plate","Steel",2,4,8,"B","Unknown","Beta","Return"',
      '"log-adjustment","2026-01-05","09:04:07","HX-100","Acme","AC-9","Hex bolt","Fasteners",4,2.5,10,"C","Ana","Unknown","Adjustment"',
      "",
    ]);
  });

  it("keeps commas, quotes and line breaks inside their cell and disarms formulas", async () => {
    const descriptions = ['Bolt, 3" long\nzinc', "=1+1", "+1", "-1", "@SUM(A1)", "\tx"];
    const { lines } = await captureExport(() =>
      exportLogsToCsv(descriptions.map((description) => log({ items: item({ description }) })), "x"),
    );
    const text = lines.join("\r\n");

    expect(text).toContain('"Bolt, 3"" long\nzinc"');
    for (const safe of ["'=1+1", "'+1", "'-1", "'@SUM(A1)", "'\tx"]) expect(text).toContain(`"${safe}"`);
  });
});

describe("exportDashboardInventoryToCsv", () => {
  const items: Item[] = [
    // 3 ≤ 50 × 10% = 5 → Low Stock (≤5); TT 3 × 2 = 6.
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
    // 20 > 40 × 15% = 6 and ≤ 40 → In Stock; TT 20 × 1.5 = 30.
    item({
      item_code: "GR-400",
      amount: 20,
      optimal_inventory: 40,
      unit_value: 1.5,
      abc_curve: "B",
      initial_quantity: 0,
    }),
    // The level is 5 × 15% = 0.75, so 1 is above it: In Stock, as on the dashboard.
    item({ item_code: "BR-500", amount: 1, optimal_inventory: 5, abc_curve: "B" }),
  ];
  const thresholds = { A: 10, B: 15, C: 20 };

  it("writes one line per item with totals and status computed from the thresholds", async () => {
    const { lines, filename } = await captureExport(() => exportDashboardInventoryToCsv(items, thresholds));

    expect(filename).toMatch(/^inventory_dashboard_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.csv$/);
    expect(lines).toEqual([
      '"Code","Vendor Name","Vendor Code","Description","Category","ABC","Qty","Initial","Optimal","TT Value","Status"',
      '"HX-100","Acme","AC-9","Hex bolt","Fasteners","A",3,60,50,6,"Low Stock (≤5)"',
      '"PL-200","","","Plate","","C",0,7,10,0,"Out of Stock"',
      '"WS-300","Acme","AC-9","Hex bolt","Fasteners","B",80,0,40,120,"Overstock"',
      '"GR-400","Acme","AC-9","Hex bolt","Fasteners","B",20,0,40,30,"In Stock"',
      '"BR-500","Acme","AC-9","Hex bolt","Fasteners","B",1,60,5,2,"In Stock"',
      "",
    ]);
  });
});
