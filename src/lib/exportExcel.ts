import "@/lib/buffer-shim";
import { entryTypeInfo } from "@shared/entry-types";
import type { AbcThresholds, StockStatus } from "@shared/stock";
import ExcelJS from "exceljs";
import { format } from "date-fns";
import { itemStockStatus, lowStockLabelLevel } from "@/lib/stock";
import type { Item, TransactionLog } from "@/types/inventory";

interface Column {
  header: string;
  key: string;
  width: number;
  numeric?: boolean;
}

async function downloadSheet(
  name: string,
  columns: Column[],
  rows: Record<string, string | number>[],
  filename: string,
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "iCTRL";
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet(name);
  worksheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0E0E0" } };
  headerRow.commit();

  worksheet.addRows(rows);
  for (const { key, numeric } of columns) {
    if (numeric) worksheet.getColumn(key).alignment = { horizontal: "right" };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}_${format(new Date(), "yyyy-MM-dd_HH-mm")}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * The Type column of a log export. A correction (adjustment) reads as
 * "Adjustment", never "Output" or "Input", so a sheet summing Output does not
 * count stock that was only recounted as consumed. A row from before
 * entry_type existed falls back to its side.
 */
export function logTypeLabel(log: Pick<TransactionLog, "entry_type" | "transaction_type">): string {
  if (log.entry_type === "return") return "Return";
  if (entryTypeInfo(log.entry_type)?.correction) return "Adjustment";
  return log.transaction_type === "checkout" ? "Output" : "Input";
}

export async function exportLogsToExcel(
  logs: TransactionLog[],
  filename: string,
  projectLabel = "Project",
): Promise<void> {
  const columns: Column[] = [
    { header: "Transaction ID", key: "TransactionID", width: 40 },
    { header: "Date", key: "Date", width: 14 },
    { header: "Time", key: "Time", width: 12 },
    { header: "Item Code", key: "ItemCode", width: 18 },
    { header: "Vendor Name", key: "VendorName", width: 24 },
    { header: "Vendor Code", key: "VendorCode", width: 18 },
    { header: "Description", key: "Description", width: 32 },
    { header: "Category", key: "Category", width: 16 },
    { header: "Quantity", key: "Quantity", width: 12, numeric: true },
    { header: "Unit Value", key: "UnitValue", width: 14, numeric: true },
    { header: "Total Value", key: "TotalValue", width: 14, numeric: true },
    { header: "ABC Curve", key: "ABCCurve", width: 12 },
    { header: "Person", key: "Person", width: 22 },
    { header: projectLabel, key: "Project", width: 22 },
    { header: "Type", key: "Type", width: 10 },
  ];
  const rows = logs.map((log) => {
    const unitValue = log.items?.unit_value ?? 0;
    const createdAt = new Date(log.created_at);
    return {
      TransactionID: log.id,
      Date: format(createdAt, "yyyy-MM-dd"),
      Time: format(createdAt, "HH:mm:ss"),
      ItemCode: log.item_code,
      VendorName: log.items?.vendors?.name ?? "",
      VendorCode: log.items?.vendor_code ?? "",
      Description: log.items?.description ?? "",
      Category: log.items?.category ?? "",
      Quantity: log.quantity,
      UnitValue: unitValue,
      TotalValue: log.quantity * unitValue,
      ABCCurve: log.items?.abc_curve ?? "",
      Person: log.profile?.full_name ?? "Unknown",
      Project: log.projects?.project_name ?? "Unknown",
      Type: logTypeLabel(log),
    };
  });
  await downloadSheet("Transactions", columns, rows, filename);
}

export async function exportDashboardInventoryToExcel(
  items: Item[],
  thresholds: AbcThresholds,
  filename = "inventory_dashboard",
): Promise<void> {
  const columns: Column[] = [
    { header: "Code", key: "Code", width: 18 },
    { header: "Vendor Name", key: "VendorName", width: 24 },
    { header: "Vendor Code", key: "VendorCode", width: 18 },
    { header: "Description", key: "Description", width: 32 },
    { header: "Category", key: "Category", width: 18 },
    { header: "ABC", key: "ABC", width: 10 },
    { header: "Qty", key: "Qty", width: 10, numeric: true },
    { header: "Initial", key: "Initial", width: 10, numeric: true },
    { header: "Optimal", key: "Optimal", width: 10, numeric: true },
    { header: "TT Value", key: "TTValue", width: 14, numeric: true },
    { header: "Status", key: "Status", width: 22 },
  ];
  const rows = items.map((item) => {
    const statusText: Record<StockStatus, string> = {
      out: "Out of Stock",
      low: `Low Stock (≤${lowStockLabelLevel(item, thresholds)})`,
      over: "Overstock",
      ok: "In Stock",
    };
    return {
      Code: item.item_code,
      VendorName: item.vendors?.name ?? "-",
      VendorCode: item.vendor_code ?? "-",
      Description: item.description,
      Category: item.category || "-",
      ABC: item.abc_curve,
      Qty: item.amount,
      Initial: item.initial_quantity ?? 0,
      Optimal: item.optimal_inventory,
      TTValue: item.amount * item.unit_value,
      Status: statusText[itemStockStatus(item, thresholds)],
    };
  });
  await downloadSheet("Inventory", columns, rows, filename);
}
