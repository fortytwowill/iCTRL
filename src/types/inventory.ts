import type { EntryType } from "@shared/entry-types";

export type ABCClassification = "A" | "B" | "C";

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

export interface TransactionLog {
  id: string;
  user_id: string | null;
  project_id: string | null;
  item_code: string;
  quantity: number;
  transaction_type: "checkout" | "restock";
  entry_type: EntryType | null;
  created_at: string;
  profile?: { id: string; full_name: string | null } | null;
  projects?: Project | null;
  items?: Item;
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
