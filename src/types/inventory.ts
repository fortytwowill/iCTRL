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
 * The ledger's row kinds and what each means for the UI. Mirrors ENTRY_TYPES
 * in server/lib/entry-types.ts, which documents the kinds;
 * src/test/entryTypeParity.test.ts fails if a kind, side or project flag
 * diverges.
 *
 * - `side` is the row's transaction_type. The logs screens split on it: Input
 *   Logs reads the restock side, Output Logs the checkout side plus returns.
 * - `project`: the row moves a project's allocation, so it can be reassigned to
 *   another project from the logs screen.
 * - `correction`: written when PATCH /api/inventory/items/:code changes an
 *   item's amount. A correction is not a restock or a checkout, and counting
 *   it as one would overstate what came in or left. There are two kinds rather
 *   than one so an upward correction never lands on the outgoing side.
 */
export const ENTRY_TYPES = {
  added_item: { label: 'Added Item', side: 'restock', project: false, correction: false },
  restock: { label: 'Restock', side: 'restock', project: false, correction: false },
  return: { label: 'Return', side: 'restock', project: true, correction: false },
  checkout: { label: 'Checkout', side: 'checkout', project: true, correction: false },
  adjustment_in: { label: 'Adjustment', side: 'restock', project: false, correction: true },
  adjustment_out: { label: 'Adjustment', side: 'checkout', project: false, correction: true },
} as const;

export type EntryType = keyof typeof ENTRY_TYPES;

/** The table row for a stored kind; undefined for a pre-entry_type row or an unknown value. */
export function entryTypeInfo(entryType: string | null | undefined) {
  return entryType && Object.prototype.hasOwnProperty.call(ENTRY_TYPES, entryType)
    ? ENTRY_TYPES[entryType as EntryType]
    : undefined;
}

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

/** Stock events an organisation can be alerted about. Must match ALERT_KINDS in server/lib/stock-rules.ts (src/test/stockStatusParity.test.ts checks). */
export const ALERT_KINDS = [
  'out_of_stock',
  'low_stock',
  'overstock',
  'back_in_stock',
  'item_added',
  'item_removed',
  'checkout_recorded',
  'return_recorded',
  'restock_received',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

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
