import * as XLSX from 'xlsx';
import { TransactionLog, Item } from '@/types/inventory';
import { format } from 'date-fns';

export interface ExportLogRow {
  Date: string;
  Time: string;
  'Item Code': string;
  'External Code': string;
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

export interface LowStockRow {
  'Item Code': string;
  'External Code': string;
  Description: string;
  Category: string;
  'Current Stock': number;
  'Optimal Stock': number;
  'Restock Level': number;
  'ABC Curve': string;
  'Low Stock Threshold': number;
  'Unit Value': number;
  'Total Value': number;
  'Shortage Value': number;
}

export function exportLogsToExcel(
  logs: TransactionLog[],
  filename: string = 'transaction_logs'
): void {
  const rows: ExportLogRow[] = logs.map(log => {
    const unitValue = log.items?.unit_value || 0;
    const totalValue = log.quantity * unitValue;
    return {
      Date: format(new Date(log.created_at), 'yyyy-MM-dd'),
      Time: format(new Date(log.created_at), 'HH:mm:ss'),
      'Item Code': log.item_code,
      'External Code': log.items?.external_item_code || '',
      Description: log.items?.description || '',
      Category: log.items?.category || '',
      Quantity: log.quantity,
      'Unit Value': unitValue,
      'Total Value': totalValue,
      'ABC Curve': log.items?.abc_curve || '',
      Person: log.personnel?.name || 'Unknown',
      Project: log.projects?.project_name || 'Unknown',
      Type: log.transaction_type === 'checkout' ? 'Output' : 'Input',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');

  // Auto-size columns
  const colWidths = Object.keys(rows[0] || {}).map(key => ({
    wch: Math.max(key.length, ...rows.map(row => String(row[key as keyof ExportLogRow] || '').length)) + 2
  }));
  worksheet['!cols'] = colWidths;

  const dateStr = format(new Date(), 'yyyy-MM-dd_HH-mm');
  XLSX.writeFile(workbook, `${filename}_${dateStr}.xlsx`);
}

export function exportLowStockToExcel(
  items: Item[],
  thresholds: { A: number; B: number; C: number },
  filename: string = 'low_stock_report'
): void {
  const lowStockItems = items.filter(item => {
    const threshold = thresholds[item.abc_curve] || 10;
    const lowStockLevel = (item.optimal_inventory * threshold) / 100;
    return item.amount <= lowStockLevel;
  });

  const rows: LowStockRow[] = lowStockItems.map(item => {
    const threshold = thresholds[item.abc_curve] || 10;
    const lowStockThreshold = Math.ceil((item.optimal_inventory * threshold) / 100);
    const shortage = Math.max(0, item.optimal_inventory - item.amount);
    const totalValue = item.amount * item.unit_value;
    
    return {
      'Item Code': item.item_code,
      'External Code': item.external_item_code || '',
      Description: item.description,
      Category: item.category,
      'Current Stock': item.amount,
      'Optimal Stock': item.optimal_inventory,
      'Restock Level': item.restock_level,
      'ABC Curve': item.abc_curve,
      'Low Stock Threshold': lowStockThreshold,
      'Unit Value': item.unit_value,
      'Total Value': totalValue,
      'Shortage Value': shortage * item.unit_value,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Low Stock');

  // Auto-size columns
  if (rows.length > 0) {
    const colWidths = Object.keys(rows[0]).map(key => ({
      wch: Math.max(key.length, ...rows.map(row => String(row[key as keyof LowStockRow] || '').length)) + 2
    }));
    worksheet['!cols'] = colWidths;
  }

  // Add summary row
  const summaryData = [
    { Metric: 'Total Low Stock Items', Value: rows.length },
    { Metric: 'Total Shortage Value', Value: rows.reduce((sum, r) => sum + r['Shortage Value'], 0).toFixed(2) },
  ];
  const summarySheet = XLSX.utils.json_to_sheet(summaryData);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  const dateStr = format(new Date(), 'yyyy-MM-dd_HH-mm');
  XLSX.writeFile(workbook, `${filename}_${dateStr}.xlsx`);
}
