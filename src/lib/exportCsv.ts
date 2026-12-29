import { entryTypeInfo } from "@shared/entry-types";
import type { AbcThresholds, StockStatus } from "@shared/stock";
import { format } from "date-fns";
import { itemStockStatus, lowStockLabelLevel } from "@/lib/stock";
import type { Item, TransactionLog } from "@/types/inventory";

/** A spreadsheet runs a cell that starts like a formula, so typed text gets a leading apostrophe. */
function cell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(header: string[], rows: (string | number)[][], filename: string): void {
  const lines = [header, ...rows].map((row) => row.map(cell).join(","));
  // The byte order mark makes Excel read the file as UTF-8.
  const blob = new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}_${format(new Date(), "yyyy-MM-dd_HH-mm")}.csv`;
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

export function exportLogsToCsv(
  logs: TransactionLog[],
  filename: string,
  projectLabel = "Project",
): void {
  const header = ["Transaction ID", "Date", "Time", "Item Code", "Vendor Name", "Vendor Code", "Description", "Category", "Quantity", "Unit Value", "Total Value", "ABC Curve", "Person", projectLabel, "Type"];
  const rows = logs.map((log) => {
    const unitValue = log.items?.unit_value ?? 0;
    const createdAt = new Date(log.created_at);
    return [
      log.id,
      format(createdAt, "yyyy-MM-dd"),
      format(createdAt, "HH:mm:ss"),
      log.item_code,
      log.items?.vendors?.name ?? "",
      log.items?.vendor_code ?? "",
      log.items?.description ?? "",
      log.items?.category ?? "",
      log.quantity,
      unitValue,
      log.quantity * unitValue,
      log.items?.abc_curve ?? "",
      log.profile?.full_name ?? "Unknown",
      log.projects?.project_name ?? "Unknown",
      logTypeLabel(log),
    ];
  });
  downloadCsv(header, rows, filename);
}

export function exportDashboardInventoryToCsv(
  items: Item[],
  thresholds: AbcThresholds,
  filename = "inventory_dashboard",
): void {
  const header = ["Code", "Vendor Name", "Vendor Code", "Description", "Category", "ABC", "Qty", "Initial", "Optimal", "TT Value", "Status"];
  const rows = items.map((item) => {
    const statusText: Record<StockStatus, string> = {
      out: "Out of Stock",
      low: `Low Stock (≤${lowStockLabelLevel(item, thresholds)})`,
      over: "Overstock",
      ok: "In Stock",
    };
    return [
      item.item_code,
      item.vendors?.name ?? "",
      item.vendor_code ?? "",
      item.description,
      item.category || "",
      item.abc_curve,
      item.amount,
      item.initial_quantity ?? 0,
      item.optimal_inventory,
      item.amount * item.unit_value,
      statusText[itemStockStatus(item, thresholds)],
    ];
  });
  downloadCsv(header, rows, filename);
}
