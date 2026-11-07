export type ABCClassification = 'A' | 'B' | 'C';

export interface Category {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface Vendor {
  id: string;
  name: string;
  contact_info: string | null;
  organization_id: string;
  created_at: string;
  updated_at: string;
}

export interface Item {
  item_code: string;
  vendor_code: string | null;
  vendor_id: string | null;
  category: string;
  description: string;
  amount: number;
  initial_quantity: number;
  restock_level: number;
  abc_curve: ABCClassification;
  optimal_inventory: number;
  unit_value: number;
  created_at: string;
  reorder_point: number | null;
  location_id: string | null;
  updated_at: string;
  vendors?: Pick<Vendor, "id" | "name" | "contact_info"> | null;
  // Present on items nested inside a transaction log, which the log tables
  // read as log.items.locations.name.
  locations?: { id: string; name: string } | null;
}

export interface Project {
  project_id: string;
  project_name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * 'adjustment_in' and 'adjustment_out' are written when PATCH
 * /api/inventory/items/:code changes `amount`, which used to move stock with
 * nothing in the ledger. They are two types rather than one because the logs
 * screens split on entry type alone: Input Logs reads the restock side, Output
 * Logs the checkout side, and a single 'adjustment' would have shown upward
 * corrections on the outgoing screen.
 */
export type EntryType =
  | 'added_item'
  | 'restock'
  | 'checkout'
  | 'return'
  | 'adjustment_in'
  | 'adjustment_out';

export interface TransactionLog {
  id: string;
  user_id: string | null;
  project_id: string | null;
  item_code: string;
  quantity: number;
  transaction_type: 'checkout' | 'restock';
  entry_type: EntryType | null;
  created_at: string;
  profile?: { id: string; full_name: string | null } | null;
  projects?: Project | null;
  items?: Item;
}

export interface ScannedCheckoutItem {
  item: Item;
  quantity: number;
}

export interface BatchCheckoutInputItem {
  item_code: string;
  quantity: number;
}

export type ScanStep = 'items';

export interface ScanSession {
  project: Project | null;
  scannedItems: ScannedCheckoutItem[];
}

export interface ABCThresholds {
  A: number;
  B: number;
  C: number;
}

/**
 * Percent-of-optimal levels below which an item counts as low stock, per ABC
 * class. A-class items are the costly, critical ones, so they trip earliest.
 *
 * These were duplicated across four files with two different sets of numbers
 * ({A:30,B:20,C:10} in the pages, {A:10,B:15,C:20} in the banner and on the
 * server), which meant the dashboard tiles and the low-stock banner could
 * disagree about the same item until the org's saved settings loaded.
 */
export const DEFAULT_ABC_THRESHOLDS: ABCThresholds = { A: 10, B: 15, C: 20 };

export interface Settings {
  id: string;
  key: string;
  value: ABCThresholds | Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/**
 * `thresholds[curve] || 10` treated a stored 0 as missing and substituted 10,
 * so a class configured never to report low stock reported it at 10% of
 * optimal instead — and 10 was a fourth number, matching neither of the two
 * threshold sets this file consolidated.
 *
 * Only a value that is absent or not finite falls back now, and it falls back
 * to that class's own documented default.
 */
function resolveThreshold(item: Item, thresholds: ABCThresholds): number {
  const configured = thresholds[item.abc_curve];
  if (typeof configured === 'number' && Number.isFinite(configured)) return configured;
  return DEFAULT_ABC_THRESHOLDS[item.abc_curve] ?? DEFAULT_ABC_THRESHOLDS.C;
}

// Helper function to check if item is low stock based on ABC classification
export function isLowStock(item: Item, thresholds: ABCThresholds): boolean {
  const lowStockLevel = (item.optimal_inventory * resolveThreshold(item, thresholds)) / 100;
  return item.amount <= lowStockLevel;
}

// Helper function to get low stock threshold value
export function getLowStockThreshold(item: Item, thresholds: ABCThresholds): number {
  return Math.ceil((item.optimal_inventory * resolveThreshold(item, thresholds)) / 100);
}

// Helper function to check if item is overstocked (Qty > Optimal)
export function isOverstock(item: Item): boolean {
  return item.amount > item.optimal_inventory;
}
export interface InventoryAlert {
  id: string;
  organization_id: string;
  item_code: string;
  alert_type: "low_stock" | "reorder";
  threshold_value: number;
  current_amount: number;
  is_dismissed: boolean;
  created_at: string;
  dismissed_at: string | null;
}
export interface SerialNumber {
  id: string;
  organization_id: string;
  item_code: string;
  serial_number: string;
  status: 'available' | 'sold' | 'returned' | 'defective';
  created_at: string;
  updated_at: string;
}

export interface BatchLot {
  id: string;
  organization_id: string;
  item_code: string;
  lot_number: string;
  expiry_date: string | null;
  quantity: number;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrder {
  id: string;
  organization_id: string;
  po_number: string;
  vendor_id: string | null;
  status: 'draft' | 'sent' | 'received' | 'closed';
  order_date: string;
  expected_delivery: string | null;
  total_amount: number;
  created_at: string;
  updated_at: string;
}

export interface POLineItem {
  id: string;
  purchase_order_id: string;
  item_code: string;
  quantity: number;
  unit_price: number;
  received_quantity: number;
}
export interface Location {
id: string;
organization_id: string;
name: string;
address: string | null;
is_active: boolean;
created_at: string;
updated_at: string;
}
export interface ItemBundle {
id: string;
organization_id: string;
bundle_item_code: string;
component_item_code: string;
quantity_required: number;
created_at: string;
}
export interface ScheduledReport {
id: string;
organization_id: string;
user_id: string;
report_type: 'inventory_summary' | 'low_stock' | 'transaction_log';
frequency: 'daily' | 'weekly' | 'monthly';
email_recipients: string[];
is_active: boolean;
last_run_at: string | null;
created_at: string;
updated_at: string;
}
