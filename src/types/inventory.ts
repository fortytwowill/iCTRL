export interface Item {
  item_code: string;
  description: string;
  amount: number;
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

export interface TransactionLog {
  id: string;
  person_id: string;
  project_id: string;
  item_code: string;
  quantity: number;
  transaction_type: string;
  created_at: string;
  personnel?: Personnel;
  projects?: Project;
  items?: Item;
}

export type ScanStep = 'person' | 'project' | 'items';

export interface ScanSession {
  person: Personnel | null;
  project: Project | null;
  scannedItems: { item: Item; quantity: number }[];
}
