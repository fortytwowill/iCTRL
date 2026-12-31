import { and, asc, count, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { items, locations, projects, transactionLogs, vendors } from "../db/schema.js";
import { AI_TOOL_NAMES, type AiCard, type AiDraft, type AiItemCard, type AiStreamEvent, type AiToolName } from "../../shared/ai.js";
import { ENTRY_TYPES, PROJECT_ENTRY_TYPES, entryTypeInfo, type EntryType } from "../../shared/entry-types.js";
import { TEXT_LIMITS } from "../../shared/limits.js";
import { stockStatus, type AbcThresholds, type StockStatus } from "../../shared/stock.js";
import { readAbcThresholds } from "./abc-thresholds.js";
import type { ProviderTool } from "./ai-provider.js";
import { logError } from "./error-reporting.js";
import { OUTSTANDING_QUANTITY } from "./ledger.js";

export type AiToolContext = { organizationId: string; canWrite: boolean };

type ToolOutcome = { result: unknown; event?: AiStreamEvent };

const NAME_MAX = 200;
const DESCRIPTION_MAX = 2000;
const CODE_MAX = TEXT_LIMITS.code;
const NAME_INPUT_MAX = TEXT_LIMITS.name;
const LIST_DEFAULT = 10;
const LIST_MAX = 20;
const WORDS_MAX = 5;
const MOVEMENTS_PER_ITEM = 10;

function clipText(value: string | null | undefined, max: number): string {
  return (value ?? "").slice(0, max);
}

function clipOptional(value: string | null | undefined, max: number): string | null {
  return value === null || value === undefined ? null : value.slice(0, max);
}

function searchWords(query: string | undefined): string[] {
  return (query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, WORDS_MAX);
}

/** A word from a query is literal text, not a LIKE pattern. */
function contains(word: string): string {
  return `%${word.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

const limitInput = z.number().int().min(1).max(LIST_MAX).default(LIST_DEFAULT);

const findItemsInput = z.object({
  query: z.string().max(NAME_INPUT_MAX).optional(),
  status: z.enum(["out", "low", "over", "ok"]).optional(),
  category: z.string().max(NAME_INPUT_MAX).optional(),
  location: z.string().max(NAME_INPUT_MAX).optional(),
  limit: limitInput,
});

const getItemInput = z.object({
  itemCode: z.string().min(1).max(CODE_MAX),
});

const findLocationsInput = z.object({
  query: z.string().max(NAME_INPUT_MAX).optional(),
  activeOnly: z.boolean().default(false),
  limit: limitInput,
});

const findProjectsInput = z.object({
  query: z.string().max(NAME_INPUT_MAX).optional(),
  activeOnly: z.boolean().default(false),
  limit: limitInput,
});

const ENTRY_TYPE_VALUES = Object.keys(ENTRY_TYPES) as [EntryType, ...EntryType[]];

const findLogsInput = z.object({
  itemCode: z.string().min(1).max(CODE_MAX).optional(),
  projectId: z.string().min(1).max(CODE_MAX).optional(),
  entryType: z.enum(ENTRY_TYPE_VALUES).optional(),
  sinceDays: z.number().int().min(1).max(365).optional(),
  limit: limitInput,
});

const draftCheckoutInput = z.object({
  projectId: z.string().min(1).max(CODE_MAX),
  items: z
    .array(
      z.object({
        itemCode: z.string().min(1).max(CODE_MAX),
        quantity: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1)
    .max(50),
});

const draftReturnInput = z.object({
  projectId: z.string().min(1).max(CODE_MAX),
  itemCode: z.string().min(1).max(CODE_MAX),
  quantity: z.number().int().min(1).max(1_000_000),
});

const ITEM_COLUMNS = {
  id: items.id,
  itemCode: items.itemCode,
  description: items.description,
  category: items.category,
  amount: items.amount,
  optimalInventory: items.optimalInventory,
  abcCurve: items.abcCurve,
  unitValue: items.unitValue,
  location: locations.name,
  vendor: vendors.name,
};

type ItemRow = {
  id: string;
  itemCode: string;
  description: string;
  category: string;
  amount: number;
  optimalInventory: number;
  abcCurve: string;
  unitValue: number;
  location: string | null;
  vendor: string | null;
};

function itemStatus(row: ItemRow, thresholds: AbcThresholds): StockStatus {
  return stockStatus(
    { amount: row.amount, optimalInventory: row.optimalInventory, abcCurve: row.abcCurve },
    thresholds,
  );
}

function toItemCard(row: ItemRow, status: StockStatus): AiItemCard {
  return {
    kind: "item",
    id: row.id,
    code: clipText(row.itemCode, CODE_MAX),
    title: clipText(row.description, NAME_MAX),
    status,
    amount: row.amount,
    optimal: row.optimalInventory,
    category: clipText(row.category, NAME_MAX),
    location: clipOptional(row.location, NAME_MAX),
    vendor: clipOptional(row.vendor, NAME_MAX),
    unitValue: row.unitValue,
  };
}

function itemQuery(organizationId: string) {
  return db
    .select(ITEM_COLUMNS)
    .from(items)
    .leftJoin(locations, and(eq(locations.id, items.locationId), eq(locations.organizationId, organizationId)))
    .leftJoin(vendors, and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, organizationId)));
}

async function itemsByLowerCodes(organizationId: string, codes: string[]): Promise<Map<string, ItemRow>> {
  const found = new Map<string, ItemRow>();
  if (codes.length === 0) return found;
  const rows = await itemQuery(organizationId).where(
    and(eq(items.organizationId, organizationId), inArray(sql`lower(${items.itemCode})`, codes)),
  );
  for (const row of rows) found.set(row.itemCode.toLowerCase(), row);
  return found;
}

async function findProject(organizationId: string, projectId: string) {
  const [project] = await db
    .select({ id: projects.projectId, name: projects.projectName, isActive: projects.isActive })
    .from(projects)
    .where(and(eq(projects.organizationId, organizationId), eq(projects.projectId, projectId)))
    .limit(1);
  return project;
}

async function runFindItems(ctx: AiToolContext, input: z.infer<typeof findItemsInput>): Promise<ToolOutcome> {
  const words = searchWords(input.query);
  const conditions = [eq(items.organizationId, ctx.organizationId)];
  if (words.length > 0) {
    for (const word of words) {
      conditions.push(
        or(
          ilike(items.itemCode, contains(word)),
          ilike(items.description, contains(word)),
          ilike(items.category, contains(word)),
          ilike(vendors.name, contains(word)),
          ilike(locations.name, contains(word)),
        )!,
      );
    }
  }
  if (input.category?.trim()) {
    conditions.push(sql`lower(${items.category}) = lower(${input.category.trim()})`);
  }
  if (input.location?.trim()) {
    conditions.push(sql`lower(${locations.name}) = lower(${input.location.trim()})`);
  }
  const thresholds = await readAbcThresholds(ctx.organizationId);
  const rows = await itemQuery(ctx.organizationId)
    .where(and(...conditions))
    .orderBy(asc(items.itemCode));
  const matched = rows
    .map((row) => ({ row, status: itemStatus(row, thresholds) }))
    .filter(({ status }) => !input.status || status === input.status);
  const total = matched.length;
  const records = matched.slice(0, input.limit).map(({ row, status }) => toItemCard(row, status));
  return {
    result: { total, records },
    ...(records.length > 0 ? { event: { type: "cards", items: records, total } as const } : {}),
  };
}

async function runGetItem(ctx: AiToolContext, input: z.infer<typeof getItemInput>): Promise<ToolOutcome> {
  const code = input.itemCode.trim().toLowerCase();
  const found = await itemsByLowerCodes(ctx.organizationId, [code]);
  const row = found.get(code);
  if (!row) return { result: { error: "Item not found." } };

  const thresholds = await readAbcThresholds(ctx.organizationId);
  const card = toItemCard(row, itemStatus(row, thresholds));
  const movementRows = await db
    .select({
      createdAt: transactionLogs.createdAt,
      quantity: transactionLogs.quantity,
      entryType: transactionLogs.entryType,
      transactionType: transactionLogs.transactionType,
      projectName: projects.projectName,
    })
    .from(transactionLogs)
    .leftJoin(
      projects,
      and(eq(projects.organizationId, ctx.organizationId), eq(projects.projectId, transactionLogs.projectId)),
    )
    .where(
      and(
        eq(transactionLogs.organizationId, ctx.organizationId),
        sql`lower(${transactionLogs.itemCode}) = lower(${row.itemCode})`,
      ),
    )
    .orderBy(desc(transactionLogs.createdAt))
    .limit(MOVEMENTS_PER_ITEM);
  const movements = movementRows.map((movement) => ({
    date: movement.createdAt.toISOString(),
    quantity: movement.quantity,
    entryType: entryTypeInfo(movement.entryType) ? (movement.entryType as EntryType) : null,
    transactionType: movement.transactionType === "checkout" ? "checkout" : "restock",
    projectName: clipOptional(movement.projectName, NAME_MAX),
  }));
  return {
    result: { item: card, movements },
    event: { type: "cards", items: [card], total: 1 },
  };
}

async function runFindLocations(
  ctx: AiToolContext,
  input: z.infer<typeof findLocationsInput>,
): Promise<ToolOutcome> {
  const conditions = [eq(locations.organizationId, ctx.organizationId)];
  if (input.activeOnly) conditions.push(eq(locations.isActive, true));
  for (const word of searchWords(input.query)) {
    conditions.push(or(ilike(locations.name, contains(word)), ilike(locations.address, contains(word)))!);
  }
  const rows = await db
    .select({
      id: locations.id,
      title: locations.name,
      address: locations.address,
      isActive: locations.isActive,
      itemCount: count(items.id),
    })
    .from(locations)
    .leftJoin(
      items,
      and(eq(items.organizationId, ctx.organizationId), eq(items.locationId, locations.id)),
    )
    .where(and(...conditions))
    .groupBy(locations.id, locations.name, locations.address, locations.isActive)
    .orderBy(asc(locations.name));
  const allCards: AiCard[] = rows.map((row) => ({
    kind: "location",
    id: row.id,
    title: clipText(row.title, NAME_MAX),
    address: clipOptional(row.address, DESCRIPTION_MAX),
    isActive: row.isActive,
    itemCount: Number(row.itemCount),
  }));
  const total = allCards.length;
  const records = allCards.slice(0, input.limit);
  return {
    result: { total, records },
    ...(records.length > 0 ? { event: { type: "cards", items: records, total } as const } : {}),
  };
}

async function runFindProjects(
  ctx: AiToolContext,
  input: z.infer<typeof findProjectsInput>,
): Promise<ToolOutcome> {
  const conditions = [eq(projects.organizationId, ctx.organizationId)];
  if (input.activeOnly) conditions.push(eq(projects.isActive, true));
  for (const word of searchWords(input.query)) {
    conditions.push(ilike(projects.projectName, contains(word)));
  }
  const rows = await db
    .select({
      id: projects.projectId,
      title: projects.projectName,
      isActive: projects.isActive,
      outstandingQuantity: OUTSTANDING_QUANTITY,
    })
    .from(projects)
    .leftJoin(
      transactionLogs,
      and(
        eq(transactionLogs.organizationId, ctx.organizationId),
        eq(transactionLogs.projectId, projects.projectId),
        inArray(transactionLogs.entryType, PROJECT_ENTRY_TYPES),
      ),
    )
    .where(and(...conditions))
    .groupBy(projects.projectId, projects.projectName, projects.isActive)
    .orderBy(asc(projects.projectName));
  const allCards: AiCard[] = rows.map((row) => ({
    kind: "project",
    id: row.id,
    title: clipText(row.title, NAME_MAX),
    isActive: row.isActive,
    outstandingQuantity: Number(row.outstandingQuantity),
  }));
  const total = allCards.length;
  const records = allCards.slice(0, input.limit);
  return {
    result: { total, records },
    ...(records.length > 0 ? { event: { type: "cards", items: records, total } as const } : {}),
  };
}

async function runFindLogs(ctx: AiToolContext, input: z.infer<typeof findLogsInput>): Promise<ToolOutcome> {
  const conditions = [eq(transactionLogs.organizationId, ctx.organizationId)];
  if (input.itemCode) {
    conditions.push(sql`lower(${transactionLogs.itemCode}) = lower(${input.itemCode.trim()})`);
  }
  if (input.projectId) conditions.push(eq(transactionLogs.projectId, input.projectId));
  if (input.entryType) conditions.push(eq(transactionLogs.entryType, input.entryType));
  if (input.sinceDays !== undefined) {
    conditions.push(gte(transactionLogs.createdAt, new Date(Date.now() - input.sinceDays * 86_400_000)));
  }
  const rows = await db
    .select({
      id: transactionLogs.id,
      itemCode: transactionLogs.itemCode,
      description: items.description,
      quantity: transactionLogs.quantity,
      entryType: transactionLogs.entryType,
      transactionType: transactionLogs.transactionType,
      projectName: projects.projectName,
      createdAt: transactionLogs.createdAt,
    })
    .from(transactionLogs)
    .leftJoin(
      items,
      and(eq(items.organizationId, ctx.organizationId), eq(items.itemCode, transactionLogs.itemCode)),
    )
    .leftJoin(
      projects,
      and(eq(projects.organizationId, ctx.organizationId), eq(projects.projectId, transactionLogs.projectId)),
    )
    .where(and(...conditions))
    .orderBy(desc(transactionLogs.createdAt));
  const allCards: AiCard[] = rows.map((row) => ({
    kind: "log",
    id: row.id,
    title: clipText(row.description || row.itemCode, NAME_MAX),
    itemCode: clipText(row.itemCode, CODE_MAX),
    quantity: row.quantity,
    entryType: entryTypeInfo(row.entryType) ? (row.entryType as EntryType) : null,
    transactionType: row.transactionType === "checkout" ? "checkout" : "restock",
    projectName: clipOptional(row.projectName, NAME_MAX),
    createdAt: row.createdAt.toISOString(),
  }));
  const total = allCards.length;
  const records = allCards.slice(0, input.limit);
  return {
    result: { total, records },
    ...(records.length > 0 ? { event: { type: "cards", items: records, total } as const } : {}),
  };
}

async function runDraftCheckout(
  ctx: AiToolContext,
  input: z.infer<typeof draftCheckoutInput>,
): Promise<ToolOutcome> {
  const project = await findProject(ctx.organizationId, input.projectId);
  if (!project) return { result: { error: "Project not found." } };
  if (!project.isActive) return { result: { error: "That project is inactive." } };

  const aggregated = new Map<string, { requestedCode: string; quantity: number }>();
  for (const line of input.items) {
    const key = line.itemCode.trim().toLowerCase();
    const existing = aggregated.get(key);
    if (existing) existing.quantity += line.quantity;
    else aggregated.set(key, { requestedCode: line.itemCode.trim(), quantity: line.quantity });
  }

  const found = await itemsByLowerCodes(ctx.organizationId, [...aggregated.keys()]);
  const draftItems: Extract<AiDraft, { kind: "checkout" }>["items"] = [];
  for (const [key, entry] of aggregated) {
    const item = found.get(key);
    if (!item) return { result: { error: `Item ${entry.requestedCode} not found.` } };
    if (item.amount < entry.quantity) {
      return {
        result: {
          error: `Not enough stock for ${item.itemCode}: ${item.amount} available, ${entry.quantity} requested.`,
        },
      };
    }
    draftItems.push({
      itemCode: clipText(item.itemCode, CODE_MAX),
      description: clipText(item.description, DESCRIPTION_MAX),
      quantity: entry.quantity,
      available: item.amount,
    });
  }

  const draft: AiDraft = {
    kind: "checkout",
    project: { id: project.id, name: clipText(project.name, NAME_MAX) },
    items: draftItems,
  };
  return {
    result: "Shown to the user. Nothing is saved until they complete the checkout in Scanner.",
    event: { type: "draft", draft },
  };
}

async function runDraftReturn(ctx: AiToolContext, input: z.infer<typeof draftReturnInput>): Promise<ToolOutcome> {
  const code = input.itemCode.trim().toLowerCase();
  const found = await itemsByLowerCodes(ctx.organizationId, [code]);
  const item = found.get(code);
  if (!item) return { result: { error: "Item not found." } };

  const project = await findProject(ctx.organizationId, input.projectId);
  if (!project) return { result: { error: "Project not found." } };
  if (!project.isActive) return { result: { error: "That project is inactive." } };

  const [allocation] = await db
    .select({ allocated: OUTSTANDING_QUANTITY })
    .from(transactionLogs)
    .where(
      and(
        eq(transactionLogs.organizationId, ctx.organizationId),
        eq(transactionLogs.itemCode, item.itemCode),
        eq(transactionLogs.projectId, project.id),
        inArray(transactionLogs.entryType, PROJECT_ENTRY_TYPES),
      ),
    );
  const allocated = Number(allocation?.allocated ?? 0);
  if (allocated < input.quantity) {
    return {
      result: {
        error: `Only ${allocated} units of ${item.itemCode} are allocated to this project.`,
      },
    };
  }

  const draft: AiDraft = {
    kind: "return",
    project: { id: project.id, name: clipText(project.name, NAME_MAX) },
    item: {
      itemCode: clipText(item.itemCode, CODE_MAX),
      description: clipText(item.description, DESCRIPTION_MAX),
    },
    quantity: input.quantity,
    allocated,
  };
  return {
    result: "Shown to the user. Nothing is saved until they complete the return in Scanner.",
    event: { type: "draft", draft },
  };
}

interface ToolDef {
  name: AiToolName;
  description: string;
  input: z.ZodType;
  write: boolean;
  run: (ctx: AiToolContext, input: never) => Promise<ToolOutcome>;
}

const TOOL_DEFS: ToolDef[] = [
  {
    name: "find_items",
    description:
      "Find inventory items by code, description, category, vendor or location. Optionally filter by stock status. Returns up to 20 items and shows them to the user as cards.",
    input: findItemsInput,
    write: false,
    run: (ctx, input) => runFindItems(ctx, input as z.infer<typeof findItemsInput>),
  },
  {
    name: "get_item",
    description: "Look up one inventory item by exact item code, with its stock details and last 10 stock movements.",
    input: getItemInput,
    write: false,
    run: (ctx, input) => runGetItem(ctx, input as z.infer<typeof getItemInput>),
  },
  {
    name: "find_locations",
    description: "List storage locations, optionally filtered by a search term, with how many items each holds.",
    input: findLocationsInput,
    write: false,
    run: (ctx, input) => runFindLocations(ctx, input as z.infer<typeof findLocationsInput>),
  },
  {
    name: "find_projects",
    description: "List projects, optionally filtered by name, with how many units each still has checked out.",
    input: findProjectsInput,
    write: false,
    run: (ctx, input) => runFindProjects(ctx, input as z.infer<typeof findProjectsInput>),
  },
  {
    name: "find_logs",
    description:
      "List recent stock movements, optionally filtered by item code, project, entry type or how many days back. Newest first.",
    input: findLogsInput,
    write: false,
    run: (ctx, input) => runFindLogs(ctx, input as z.infer<typeof findLogsInput>),
  },
  {
    name: "draft_checkout",
    description:
      "Prepare a checkout draft for a project and one or more items. Nothing is saved; the user reviews and confirms it in Scanner.",
    input: draftCheckoutInput,
    write: true,
    run: (ctx, input) => runDraftCheckout(ctx, input as z.infer<typeof draftCheckoutInput>),
  },
  {
    name: "draft_return",
    description:
      "Prepare a return draft for one item against a project allocation. Nothing is saved; the user reviews and confirms it in Scanner.",
    input: draftReturnInput,
    write: true,
    run: (ctx, input) => runDraftReturn(ctx, input as z.infer<typeof draftReturnInput>),
  },
];

const TOOL_BY_NAME = new Map(TOOL_DEFS.map((tool) => [tool.name, tool]));

export function assistantTools(canWrite: boolean): ProviderTool[] {
  return TOOL_DEFS.filter((tool) => canWrite || !tool.write).map((tool) => {
    const { $schema: _schema, ...parameters } = z.toJSONSchema(tool.input, { io: "input" });
    return {
      type: "function" as const,
      function: { name: tool.name, description: tool.description, parameters },
    };
  });
}

export async function runTool(ctx: AiToolContext, name: string, args: string): Promise<ToolOutcome> {
  const tool = TOOL_BY_NAME.get(name as AiToolName);
  if (!tool || (tool.write && !ctx.canWrite)) return { result: { error: "Tool unavailable." } };
  if (!AI_TOOL_NAMES.includes(name as AiToolName)) return { result: { error: "Tool unavailable." } };

  let raw: unknown = {};
  if (args.trim() !== "") {
    try {
      raw = JSON.parse(args);
    } catch {
      return { result: { error: "Invalid tool arguments." } };
    }
  }
  const parsed = tool.input.safeParse(raw);
  if (!parsed.success) return { result: { error: "Invalid tool arguments." } };
  try {
    return await tool.run(ctx, parsed.data as never);
  } catch (error) {
    logError("AI tool failed", error, ctx.organizationId);
    return { result: { error: "Lookup failed." } };
  }
}
