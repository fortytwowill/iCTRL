export type ABCClassification = 'A' | 'B' | 'C';

export interface Category {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface Item {
  item_code: string;
  external_item_code: string | null;
  category: string;
  description: string;
  amount: number;
  initial_quantity: number;
  restock_level: number;
  abc_curve: ABCClassification;
  optimal_inventory: number;
  unit_value: number;
  created_at: string;
  updated_at: string;
}

export interface Personnel {
  person_id: string;
  name: string;
  person_barcode: string;
  created_at: string;
  updated_at: string;
}

export interface Project {
  project_id: string;
  project_name: string;
  project_barcode: string;
  created_at: string;
  updated_at: string;
}

export type EntryType = 'added_item' | 'restock' | 'checkout';

export interface TransactionLog {
  id: string;
  person_id: string;
  project_id: string | null;
  item_code: string;
  quantity: number;
  transaction_type: 'checkout' | 'restock';
  entry_type: EntryType | null;
  created_at: string;
  personnel?: Personnel;
  projects?: Project | null;
  items?: Item;
}

export type ScanStep = 'person' | 'project' | 'items';

export interface ScanSession {
  person: Personnel | null;
  project: Project | null;
  scannedItems: { item: Item; quantity: number }[];
}

export interface ABCThresholds {
  A: number;
  B: number;
  C: number;
}

export interface Settings {
  id: string;
  key: string;
  value: ABCThresholds | Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// Helper function to check if item is low stock based on ABC classification
export function isLowStock(item: Item, thresholds: ABCThresholds): boolean {
  const threshold = thresholds[item.abc_curve] || 10;
  const lowStockLevel = (item.optimal_inventory * threshold) / 100;
  return item.amount <= lowStockLevel;
}

// Helper function to get low stock threshold value
export function getLowStockThreshold(item: Item, thresholds: ABCThresholds): number {
  const threshold = thresholds[item.abc_curve] || 10;
  return Math.ceil((item.optimal_inventory * threshold) / 100);
}

// Helper function to check if item is overstocked (Qty > Optimal)
export function isOverstock(item: Item): boolean {
  return item.amount > item.optimal_inventory;
}
