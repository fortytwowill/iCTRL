import { relations, sql } from "drizzle-orm";
import type { AiMessageData } from "../../shared/ai.js";
import {
  pgTable,
  text,
  timestamp,
  boolean,
  index,
  uniqueIndex,
  integer,
  check,
  foreignKey,
  jsonb,
  primaryKey,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  role: text("role"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires", { withTimezone: true }),
  // Per-user sheet geometry for the label printer, as JSON text. It belongs to
  // the person rather than the organisation because two people in one
  // warehouse routinely load different label stock. Better Auth ignores
  // columns it does not know about.
  labelFormat: text("label_format"),
  // "en", "fr" or "es"; null until the person has signed in with a build that records it.
  language: text("language"),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id").references(() => organization.id, {
      onDelete: "set null",
    }),
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  metadata: text("metadata"),
});

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("member_organizationId_idx").on(table.organizationId),
    index("member_userId_idx").on(table.userId),
    // One membership per person per organisation. Without this, two
    // concurrent invitation acceptances both see "no membership yet" under
    // READ COMMITTED and both insert, and every later lookup uses LIMIT 1 —
    // so removing the user deletes one row and leaves them in the org, and
    // their effective role becomes whichever duplicate Postgres returns.
    uniqueIndex("member_org_user_idx").on(table.organizationId, table.userId),
  ],
);

/**
 * The name a person had when they were removed. Their movements keep showing it: the account
 * is still theirs to rename, but no longer speaks for the organisation.
 */
export const formerMembers = pgTable(
  "former_members",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index("former_members_user_id_idx").on(table.userId),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").default("pending").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
    uniqueIndex("invitation_org_pending_email_uidx")
      .on(table.organizationId, sql`lower(${table.email})`)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));

// --- iCTRL Domain Tables ---

export const vendors = pgTable(
  "vendors",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contactInfo: text("contact_info"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    orgIdx: index("vendors_org_idx").on(table.organizationId),
    // Composite foreign-key target for items(organization_id, vendor_id).
    orgIdUidx: uniqueIndex("vendors_org_id_uidx").on(table.organizationId, table.id),
    orgNameIdx: uniqueIndex("vendors_org_name_idx").on(table.organizationId, table.name),
  }),
);

export const categories = pgTable(
  "categories",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    orgNameIdx: uniqueIndex("categories_org_name_idx").on(table.organizationId, table.name),
  }),
);

export const locations = pgTable(
  "locations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    address: text("address"),
    // Locations are retired, not deleted: transaction history still points at
    // them. src/pages/Locations.tsx has always had an Active switch and badge
    // bound to this field.
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    // Same rule `categories` has always had: a name is how a location is
    // identified everywhere it is displayed, so two of them inside one
    // organisation cannot be told apart. The route checks first and answers 409
    // (server/routes/locations.ts); this index is what makes the rule true even
    // for a caller that races it.
    orgNameIdx: uniqueIndex("locations_org_name_idx").on(table.organizationId, table.name),
    orgIdx: index("locations_org_idx").on(table.organizationId),
    // Composite foreign-key target for items(organization_id, location_id).
    orgIdUidx: uniqueIndex("locations_org_id_uidx").on(table.organizationId, table.id),
  }),
);

export const projects = pgTable(
  "projects",
  {
    projectId: text("project_id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectName: text("project_name").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    orgIdx: index("projects_org_idx").on(table.organizationId),
    // Composite foreign-key target for transaction_logs(organization_id, project_id).
    orgProjectIdUidx: uniqueIndex("projects_org_project_id_uidx").on(table.organizationId, table.projectId),
    orgNameIdx: uniqueIndex("projects_org_name_idx").on(table.organizationId, table.projectName),
  }),
);

// Stock is identified by item_code, which is what gets printed on a label and
// read by the scanner. The surrogate id exists so the code can be corrected
// without breaking the ledger's foreign keys.
export const items = pgTable(
  "items",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    itemCode: text("item_code").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default(""),
    vendorCode: text("vendor_code"),
    vendorId: text("vendor_id").references(() => vendors.id, { onDelete: "set null" }),
    locationId: text("location_id").references(() => locations.id, { onDelete: "set null" }),
    amount: integer("amount").default(0).notNull(),
    initialQuantity: integer("initial_quantity").default(0).notNull(),
    restockLevel: integer("restock_level").default(0).notNull(),
    // 'A' | 'B' | 'C'. Drives the low-stock threshold together with the org's
    // ABC settings; see stockStatus in shared/stock.ts.
    abcCurve: text("abc_curve").default("C").notNull(),
    optimalInventory: integer("optimal_inventory").default(0).notNull(),
    unitValue: integer("unit_value").default(0).notNull(),
    reorderPoint: integer("reorder_point"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    // An item code must be unique inside an organisation but may repeat across
    // organisations, which is also what the scanner lookup assumes.
    orgCodeIdx: uniqueIndex("items_org_code_idx").on(table.organizationId, table.itemCode),
    // Scanners uppercase codes, so two codes differing only in case are the same
    // item on the shelf. The exact-case index above stays as the FK target.
    orgCodeLowerIdx: uniqueIndex("items_org_code_lower_idx").on(
      table.organizationId,
      sql`lower(${table.itemCode})`,
    ),
    orgIdx: index("items_org_idx").on(table.organizationId),
    // DELETE /api/locations/:id checks what still points here before refusing,
    // and the location filter narrows by this pair.
    orgLocationIdx: index("items_org_location_idx").on(table.organizationId, table.locationId),
    // Both foreign keys on each column look rows up by its id: the pair below, and
    // the single-column one that clears the reference when the parent goes.
    vendorIdx: index("items_vendor_id_idx").on(table.vendorId),
    locationIdx: index("items_location_id_idx").on(table.locationId),
    // Renaming or deleting a category finds its items by this pair.
    orgCategoryIdx: index("items_org_category_idx").on(table.organizationId, table.category),
    // Backstop for the application checks in server/routes/inventory.ts: no
    // route writes a negative amount, and a bug that tried would now fail its
    // transaction instead of storing it.
    amountNonNegative: check("items_amount_nonnegative", sql`${table.amount} >= 0`),
    // A referenced vendor or location must belong to the same organization.
    // The single-column references above still handle ON DELETE SET NULL.
    orgVendorFk: foreignKey({
      name: "items_org_vendor_fk",
      columns: [table.organizationId, table.vendorId],
      foreignColumns: [vendors.organizationId, vendors.id],
    }),
    orgLocationFk: foreignKey({
      name: "items_org_location_fk",
      columns: [table.organizationId, table.locationId],
      foreignColumns: [locations.organizationId, locations.id],
    }),
  }),
);

// Append-only ledger. Rows are never updated in place by stock movements; an
// edit from the logs screen is a correction, not a new movement.
export const transactionLogs = pgTable(
  "transaction_logs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    itemCode: text("item_code").notNull(),
    projectId: text("project_id").references(() => projects.projectId, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    quantity: integer("quantity").notNull(),
    // The row's kind and its side ('checkout' | 'restock') are declared together
    // in shared/entry-types.ts, which also says which kinds move a project's
    // allocation. Routes write both columns through ledgerEntry(); never set them
    // by hand. entry_type is null only on rows that predate it.
    transactionType: text("transaction_type").notNull(),
    entryType: text("entry_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    orgCreatedIdx: index("transaction_logs_org_created_idx").on(table.organizationId, table.createdAt),
    orgItemIdx: index("transaction_logs_org_item_idx").on(table.organizationId, table.itemCode),
    // The outstanding-balance read (POST /return, PATCH /logs/:id) and the
    // returns/allocations grouping both filter (org, item) and slice by
    // project; this index keeps that scan to the item's own rows.
    orgItemProjectIdx: index("transaction_logs_org_item_project_idx").on(
      table.organizationId,
      table.itemCode,
      table.projectId,
    ),
    // Looked up when a project or an account is deleted.
    projectIdx: index("transaction_logs_project_id_idx").on(table.projectId),
    userIdx: index("transaction_logs_user_id_idx").on(table.userId),
    // The ledger code must exist in the caller's own organization. Renames
    // cascade; deleting an item with history is refused until the history is
    // removed through the route.
    orgItemFk: foreignKey({
      name: "transaction_logs_org_item_fk",
      columns: [table.organizationId, table.itemCode],
      foreignColumns: [items.organizationId, items.itemCode],
    }).onUpdate("cascade"),
    // A referenced project must belong to the same organization. The
    // single-column reference above still handles ON DELETE SET NULL.
    orgProjectFk: foreignKey({
      name: "transaction_logs_org_project_fk",
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.projectId],
    }),
  }),
);

// What a ledger row said before each edit or delete. Written only by the trigger of
// migration 0014, as the database owner; the app can read it and never change it.
export const transactionLogHistory = pgTable(
  "transaction_log_history",
  {
    id: text("id")
      .primaryKey()
      .default(sql`gen_random_uuid()::text`),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // No foreign key: the history outlives the row, and the account that changed it.
    logId: text("log_id").notNull(),
    operation: text("operation").notNull(),
    changedBy: text("changed_by"),
    changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
    oldRow: jsonb("old_row").notNull(),
    newRow: jsonb("new_row"),
  },
  (table) => ({
    orgLogIdx: index("transaction_log_history_org_log_idx").on(table.organizationId, table.logId, table.changedAt),
  }),
);

// Generic per-organisation key-value store. `value` is JSON text so a setting
// can hold a scalar (the Projects label) or an object (ABC thresholds, the
// outbound email configuration) without a migration per setting.
export const settings = pgTable(
  "settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => ({
    orgKeyIdx: uniqueIndex("settings_org_key_idx").on(table.organizationId, table.key),
  }),
);

export const bugReports = pgTable(
  "bug_reports",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    // Where the reporter was when they hit it; far more useful than a title.
    pageUrl: text("page_url"),
    // Optional screenshot: bytes as base64 text (drizzle-orm 0.45 pg-core has
    // no bytea helper — verified in installed node_modules), mime sniffed
    // server-side from magic bytes, never the client-supplied header.
    screenshotMime: text("screenshot_mime"),
    screenshotData: text("screenshot_data"),
    screenshotSize: integer("screenshot_size"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    orgIdx: index("bug_reports_org_idx").on(table.organizationId),
    // Also read by the per-person quota in server/routes/bug-reports.ts.
    userIdx: index("bug_reports_user_id_idx").on(table.userId),
  }),
);
export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ai_conversations_org_id_uidx").on(table.organizationId, table.id),
    index("ai_conversations_owner_updated_idx").on(table.organizationId, table.ownerUserId, table.updatedAt),
  ],
);

export const aiMessages = pgTable(
  "ai_messages",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    sequence: integer("sequence").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    // Cards and drafts shown with the assistant message; null for user rows and plain answers.
    data: jsonb("data").$type<AiMessageData>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "ai_messages_org_conversation_fk",
      columns: [table.organizationId, table.conversationId],
      foreignColumns: [aiConversations.organizationId, aiConversations.id],
    }).onDelete("cascade"),
    uniqueIndex("ai_messages_conversation_sequence_uidx").on(table.conversationId, table.sequence),
    index("ai_messages_org_conversation_sequence_idx").on(table.organizationId, table.conversationId, table.sequence),
    check("ai_messages_role_check", sql`${table.role} IN ('user', 'assistant')`),
  ],
);

export const aiConversationShares = pgTable(
  "ai_conversation_shares",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    sharedWithUserId: text("shared_with_user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "ai_conversation_shares_org_conversation_fk",
      columns: [table.organizationId, table.conversationId],
      foreignColumns: [aiConversations.organizationId, aiConversations.id],
    }).onDelete("cascade"),
    uniqueIndex("ai_conversation_shares_conversation_recipient_uidx").on(table.conversationId, table.sharedWithUserId),
    index("ai_conversation_shares_org_recipient_idx").on(table.organizationId, table.sharedWithUserId),
  ],
);

export const aiUsageMonthly = pgTable(
  "ai_usage_monthly",
  {
    organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    cap: integer("cap").default(1_000_000).notNull(),
    reservedTokens: integer("reserved_tokens").default(0).notNull(),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    estimatedTokens: integer("estimated_tokens").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.month] }),
    check("ai_usage_monthly_nonnegative_check", sql`${table.cap} >= 0 AND ${table.reservedTokens} >= 0 AND ${table.inputTokens} >= 0 AND ${table.outputTokens} >= 0 AND ${table.estimatedTokens} >= 0`),
  ],
);
