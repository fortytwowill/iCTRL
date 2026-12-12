// ─── Excel Export Utilities ───────────────────────────────────────────────────
// Uses ExcelJS (actively maintained, no known CVEs) instead of the abandoned
// xlsx/SheetJS package which has unpatched HIGH + MEDIUM vulnerabilities.

import '@/lib/buffer-shim';
import ExcelJS from 'exceljs';
import { TransactionLog, Item, entryTypeInfo } from '@/types/inventory';
import { format } from 'date-fns';

// ─── Row shapes ───────────────────────────────────────────────────────────────

export interface ExportLogRow {
  'Transaction ID': string;
  Date: string;
  Time: string;
  'Item Code': string;
  'Vendor Name': string;
  'Vendor Code': string;
  Description: string;
  Category: string;
  Quantity: number;
  'Unit Value': number;
  'Total Value': number;
  'ABC Curve': string;
  Person: string;
  Project: string;
  Type: string;
}

export interface DashboardInventoryRow {
  Code: string;
  'Vendor Name': string;
  'Vendor Code': string;
  Description: string;
  Category: string;
  ABC: string;
  Qty: number;
  Initial: number;
  Optimal: number;
  'TT Value': number;
  Status: string;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Triggers a browser download for an ExcelJS workbook. */
async function triggerDownload(workbook: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Applies bold + light-grey fill to the header row of a worksheet. */
function styleHeaderRow(worksheet: ExcelJS.Worksheet): void {
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };
  headerRow.commit();
}

/**
 * The Type column of a log export. A correction (adjustment) reads as
 * "Adjustment", never "Output" or "Input", so a sheet summing Output does not
 * count stock that was only recounted as consumed. A row from before
 * entry_type existed falls back to its side.
 */
export function logTypeLabel(log: Pick<TransactionLog, 'entry_type' | 'transaction_type'>): string {
  if (log.entry_type === 'return') return 'Return';
  if (entryTypeInfo(log.entry_type)?.correction) return 'Adjustment';
  return log.transaction_type === 'checkout' ? 'Output' : 'Input';
}

// ─── Public export functions ──────────────────────────────────────────────────

/**
 * Exports transaction logs to an `.xlsx` file and triggers a browser download.
 * Now async — callers should `await` or `.catch()` this call.
 */
export async function exportLogsToExcel(
  logs: TransactionLog[],
  filename: string = 'transaction_logs',
  projectLabel?: string
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'IMStool';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Transactions');

  const projectHeader = projectLabel || 'Project';
  worksheet.columns = [
    { header: 'Transaction ID', key: 'TransactionID', width: 40 },
    { header: 'Date',          key: 'Date',         width: 14 },
    { header: 'Time',          key: 'Time',         width: 12 },
    { header: 'Item Code',     key: 'ItemCode',     width: 18 },
    { header: 'Vendor Name',   key: 'VendorName',   width: 24 },
    { header: 'Vendor Code', key: 'ExternalCode', width: 18 },
    { header: 'Description',   key: 'Description',  width: 32 },
    { header: 'Category',      key: 'Category',     width: 16 },
    { header: 'Quantity',      key: 'Quantity',     width: 12 },
    { header: 'Unit Value',    key: 'UnitValue',   width: 14 },
    { header: 'Total Value',   key: 'TotalValue',  width: 14 },
    { header: 'ABC Curve',     key: 'ABCCurve',    width: 12 },
    { header: 'Person',        key: 'Person',       width: 22 },
    { header: projectHeader,   key: 'Project',      width: 22 },
    { header: 'Type',          key: 'Type',        width: 10 },
  ];

  styleHeaderRow(worksheet);

  for (const log of logs) {
    const unitValue = log.items?.unit_value ?? 0;
    worksheet.addRow({
      TransactionID: log.id,
      // `created_at` is an instant and date-fns formats in the local zone, so
      // these match the day and time the log cards show the same row.
      Date:         format(new Date(log.created_at), 'yyyy-MM-dd'),
      Time:         format(new Date(log.created_at), 'HH:mm:ss'),
      ItemCode:     log.item_code,
      VendorName:   log.items?.vendors?.name ?? '',
      ExternalCode: log.items?.vendor_code ?? '',
      Description:  log.items?.description ?? '',
      Category:     log.items?.category ?? '',
      Quantity:     log.quantity,
      UnitValue:    unitValue,
      TotalValue:   log.quantity * unitValue,
      ABCCurve:     log.items?.abc_curve ?? '',
      Person:       log.profile?.full_name ?? 'Unknown',
      Project:      log.projects?.project_name ?? 'Unknown',
      Type:         logTypeLabel(log),
    });
  }

  // Right-align numeric columns
  ['Quantity', 'UnitValue', 'TotalValue'].forEach((key) => {
    worksheet.getColumn(key).alignment = { horizontal: 'right' };
  });

  const dateStr = format(new Date(), 'yyyy-MM-dd_HH-mm');
  await triggerDownload(workbook, `${filename}_${dateStr}.xlsx`);
}

/**
 * Exports inventory items shown on the dashboard table view.
 * Output columns intentionally match the dashboard UI headers.
 */
export async function exportDashboardInventoryToExcel(
  items: Item[],
  thresholds: { A: number; B: number; C: number },
  filename: string = 'inventory_dashboard'
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'IMStool';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Inventory');
  worksheet.columns = [
    { header: 'Code',        key: 'Code',       width: 18 },
    { header: 'Vendor Name', key: 'VendorName', width: 24 },
    { header: 'Vendor Code', key: 'VendorCode', width: 18 },
    { header: 'Description', key: 'Description', width: 32 },
    { header: 'Category',    key: 'Category',   width: 18 },
    { header: 'ABC',         key: 'ABC',        width: 10 },
    { header: 'Qty',         key: 'Qty',        width: 10 },
    { header: 'Initial',     key: 'Initial',    width: 10 },
    { header: 'Optimal',     key: 'Optimal',    width: 10 },
    { header: 'TT Value',    key: 'TTValue',    width: 14 },
    { header: 'Status',      key: 'Status',     width: 22 },
  ];

  styleHeaderRow(worksheet);

  for (const item of items) {
    const thresholdPercent = thresholds[item.abc_curve as keyof typeof thresholds] ?? 10;
    const thresholdValue = Math.ceil((item.optimal_inventory * thresholdPercent) / 100);
    let status = 'In Stock';

    if (item.amount === 0) {
      status = 'Out of Stock';
    } else if (item.amount <= thresholdValue) {
      status = `Low Stock (≤${thresholdValue})`;
    } else if (item.amount > item.optimal_inventory) {
      status = 'Overstock';
    }

    worksheet.addRow({
      Code: item.item_code,
      VendorName: item.vendors?.name ?? '-',
      VendorCode: item.vendor_code ?? '-',
      Description: item.description,
      Category: item.category || '-',
      ABC: item.abc_curve,
      Qty: item.amount,
      Initial: item.initial_quantity ?? 0,
      Optimal: item.optimal_inventory,
      TTValue: item.amount * item.unit_value,
      Status: status,
    });
  }

  ['Qty', 'Initial', 'Optimal', 'TTValue'].forEach((key) => {
    worksheet.getColumn(key).alignment = { horizontal: 'right' };
  });

  const dateStr = format(new Date(), 'yyyy-MM-dd_HH-mm');
  await triggerDownload(workbook, `${filename}_${dateStr}.xlsx`);
}
