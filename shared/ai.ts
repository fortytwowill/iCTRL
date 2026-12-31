import type { EntryType } from "./entry-types.js";
import type { StockStatus } from "./stock.js";

export const AI_TOOL_NAMES = [
  "find_items",
  "get_item",
  "find_locations",
  "find_projects",
  "find_logs",
  "draft_checkout",
  "draft_return",
] as const;
export type AiToolName = (typeof AI_TOOL_NAMES)[number];

export const AI_LOCALES = ["en", "fr", "es"] as const;
export type AiLocale = (typeof AI_LOCALES)[number];

export type AiItemCard = {
  kind: "item";
  id: string;
  code: string;
  title: string;
  status: StockStatus;
  amount: number;
  optimal: number;
  category: string;
  location: string | null;
  vendor: string | null;
  unitValue: number;
};
export type AiLocationCard = {
  kind: "location";
  id: string;
  title: string;
  address: string | null;
  isActive: boolean;
  itemCount: number;
};
export type AiProjectCard = {
  kind: "project";
  id: string;
  title: string;
  isActive: boolean;
  outstandingQuantity: number;
};
export type AiLogCard = {
  kind: "log";
  id: string;
  title: string;
  itemCode: string;
  quantity: number;
  entryType: EntryType | null;
  transactionType: "checkout" | "restock";
  projectName: string | null;
  createdAt: string;
};
export type AiCard = AiItemCard | AiLocationCard | AiProjectCard | AiLogCard;

export type AiDraft =
  | {
      kind: "checkout";
      project: { id: string; name: string };
      items: { itemCode: string; description: string; quantity: number; available: number }[];
    }
  | {
      kind: "return";
      project: { id: string; name: string };
      item: { itemCode: string; description: string };
      quantity: number;
      allocated: number;
    };

export type AiMessageData = { cards?: AiCard[]; cardTotal?: number; drafts?: AiDraft[] };
export type AiHistoryMessage = {
  role: "user" | "assistant";
  content: string;
  cards?: AiCard[];
  drafts?: AiDraft[];
};
export type AiStreamEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: AiToolName }
  | { type: "cards"; items: AiCard[]; total: number }
  | { type: "draft"; draft: AiDraft }
  | { type: "done" }
  | { type: "error"; message: string };
