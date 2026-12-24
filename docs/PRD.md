# InventoryCTRL (iCTRL) — Product Requirements Document

> **Version**: Fork of 1.0 · **Status**: Self-hosted open-source fork · **Last Updated**: December 2026

---

## 1. Executive Summary

iCTRL is a self-hosted, open-source multi-tenant inventory management platform built for small and medium businesses that consume warehouse materials during project execution — not direct retail sales. Organisations keep a central inventory, check items out to active projects or jobs via QR/barcode scanning, track movements in an audit ledger, and export transaction logs and dashboard inventory to Excel. Per-project consumption reporting is a roadmap item, not yet implemented.

---

## 2. Problem Statement

Construction firms, maintenance companies, field-service businesses, and similar SMBs share a common operational pattern: they purchase materials in bulk, store them in a warehouse, and deploy those materials across multiple active projects. At the end of each project they need to know **exactly** what was consumed and at what cost so they can bill their clients accurately.

Existing inventory tools — inFlow Inventory, Zoho Inventory, Cin7, Fishbowl, and NetSuite — are built around traditional retail or manufacturing workflows: purchase orders, sales orders, and direct point-of-sale transactions. They assume inventory leaves the warehouse as a **sale** to an external customer.

**None of these tools natively support the "check-out to project → track consumption → bill client" workflow.** This forces SMBs into manual spreadsheets, error-prone workarounds, or expensive ERP customizations that don't fit their scale or budget.

InventoryCTRL solves this by making **project-based inventory consumption** the core primitive — not an afterthought.

---

## 3. Target Audience

### Primary Persona: Operations / Warehouse Manager

- **Company type**: SMBs with 5–100 employees in construction, maintenance, field services, HVAC, electrical, plumbing, landscaping, or any trade/service business that allocates materials to jobs.

- **Pain point**: Restock before running out of critical materials, tracking which materials went to which job, how much was used vs. returned, and generating accurate cost reports for client invoicing.

- **Current workflow**: Spreadsheets, paper logs, or generic inventory tools that require manual reconciliation.

- **Decision criteria**: No per-user or per-plan licensing fees, mobile-friendly scanning for warehouse use, and exportable reports for accounting/billing.

### Secondary Personas

- **Company owner/founder** — Wants visibility into inventory costs per project.

- **Warehouse staff** — Day-to-day users who scan items in/out; need a fast, reliable mobile scanning experience.

---

## 4. Core Feature Set

### 4.1 Authentication & Multi-Tenancy

| Capability | Detail |

|---|---|

| Auth provider | better-auth (email + password, magic link) |

| Data isolation | Organization-scoped in the API by the guards in `server/lib/`, with tenant FK and unique constraints in `server/db/schema.ts` as a backstop; no database row-level security |

| Request protection | `/api/auth` request bodies capped by `server/lib/auth-body-limit.ts`; no CAPTCHA or login lockout in the app |

| Password recovery | Forgot-password email flow; in-app reset-password form |

| Sign-up | New user creates an account and must confirm the email address from a mailed link before any session is opened (password sign-in re-sends the link; invitations are accepted only by a confirmed address); with no membership yet, `/create-organization` collects name and slug and calls `POST /api/auth/organization/create`, making the caller `master_admin`. A user may make 10 such requests a day; the name is limited to 100 characters |

### 4.2 User Roles & Permissions

Four active roles enforce access throughout the application:

| Role | Manage Entities | Scan / Restock | View Dashboard & Logs | Manage Users |

|---|---|---|---|---|

| `master_admin` | ✅ | ✅ | ✅ | ✅ |

| `admin` | ✅ | ✅ | ✅ | ✅ |

| `user` | ✅ | ✅ | ✅ | ❌ |

| `read_only` | ❌ | ❌ | ✅ | ❌ |

- `master_admin` is assigned automatically to the organization creator and **cannot be reassigned**.

- Server-side write access follows `requireOrgWrite`: every role except `read_only` may change organisation data; invitation, user, settings and configuration routes add narrower admin or master-admin guards.

- Route-level guards enforce access: `ProtectedRoute` (authenticated), `AdminRoute` (admin roles only), `MasterAdminRoute` (organization creator only). Server-side authorization is independent of these and is the real boundary.

### 4.3 User & Invitation Management

*Admin-only feature.*

- **Invite users** by email with a pre-assigned role from `ASSIGNABLE_ORG_ROLES` (`admin`, `user`, `read_only`) via `POST /api/invitations`; `master_admin` is creator-only and never assignable. A member may send 30 invitations an hour and an organization 100 a day; past that the route answers 429.

- **Invitation acceptance** — Invited users receive a link, create credentials if new, and are attached to the inviting organization. The server rejects any role on the invitation that is not assignable, and any invitation whose issuer is no longer an administrator of the organization; removing or demoting an administrator cancels the invitations they issued.

- **Management actions**: View pending invitations and cancel one via `GET`/`DELETE /api/invitations` (`/:id`); change active user roles and remove users via `PATCH /api/users/:userId/role` and `DELETE /api/users/:userId`.

- **Duplicate and expiry handling**: One pending invitation exists per organisation and lower-cased email (`invitation_org_pending_email_uidx`); an expired pending row is reissued rather than duplicated, and a concurrent insert answers `already_pending`.

### 4.4 Inventory Management

*Writes require a role that may change data (`master_admin`, `admin`, or `user`); `read_only` is view-only.*

#### Items

Each item represents a distinct SKU in the warehouse:

| Field | Description |

|---|---|

| `item_code` | Unique SKU identifier per organisation (`UNIQUE(organization_id, item_code)`); the surrogate `id` is the primary key |

| `description` | Human-readable name |

| `category` | Classification group |

| `vendor` / `vendor_code` | Supplier reference; `vendor_id` must belong to the same organisation |

| `amount` | Current quantity on hand |

| `initial_quantity` | Original quantity when created |

| `restock_level` | Running total of all restocks |

| `optimal_inventory` | Target stock level |

| `unit_value` | Cost per unit (used for value calculations) |

| `abc_curve` | ABC classification: **A** (high-value), **B** (mid-value), **C** (low-value) |

#### Categories, Vendors, Locations, Projects

| Entity | Key Attributes | Notes |

|---|---|---|

| Categories | Name | Classify items into groups; name unique per organisation |

| Vendors | Name, contact info | Organization-scoped supplier records; name unique per organisation |

| Projects | Name, active/inactive toggle | Items are checked out **to** a project; name unique per organisation |

| Locations | Name, active toggle, address | Organization-scoped warehouses; name unique per organisation; items reference one |

#### Custom Project Label

The "Project" entity supports **customizable naming** per organization. Admins can rename it to "Job", "Work Order", "Contract", etc. This label propagates throughout the UI and QR code formats.

### 4.5 QR Code & Barcode Scanning

*Available to `user`, `admin`, and `master_admin` roles.*

| Capability | Detail |

|---|---|

| Scanner modes | **Checkout** (items leave warehouse to a project) and **Return** (items come back) |

| Scanning method | Camera-based via `html5-qrcode` library |

| QR formats | Structured (`Item code: ITEMXXX`) or plain barcode strings (backward-compatible) |

| Audio feedback | Success beep (1200 Hz, 150 ms) and error beep (300 Hz, 300 ms) via Web Audio API |

| Batch operations | Scan multiple items into a session, adjust quantities, confirm all at once |

| Double-scan prevention | 1.5-second cooldown between scans |

| QR generation | Generate and print QR codes for any item or project — individual or batch print |

### 4.6 Transaction Logs

Stock-affecting movements append immutable ledger entries; quantity, item code and entry type cannot be rewritten, and corrections are recorded as adjustment entries.

| Field | Values |

|---|---|

| `transaction_type` | `checkout` or `restock` |

| `entry_type` | `added_item`, `restock`, `return`, `checkout`, `adjustment_in`, `adjustment_out` |

| Associated data | User (who), timestamp (when), item (what), quantity (how much), project (where) |

**Two log views:**

- **Output Logs** — Shows checkouts, returns, and downward corrections (`checkout`, `return`, `adjustment_out`).

- **Input Logs** — Shows newly added items, restocks, returns, and upward corrections (`added_item`, `restock`, `return`, `adjustment_in`).

**Filtering** by entry type, category, project, month, and year. Users with write access can correct a log's project and timestamp; quantity, item code and entry type cannot be changed here — record a compensating movement instead. All log views support pagination and Excel export.

### 4.7 Dashboard

The main landing page after login:

- **Inventory overview** — All items displayed in a searchable grid or list view.

- **ABC classification badges** — Color-coded A/B/C indicators per item.

- **Stock status** — Visual indicators for low stock, overstock, and healthy stock levels.

- **Low-stock logic** — An item is low-stock when `amount ≤ (optimal_inventory × ABC_threshold / 100)`.

- **QR code generation** — Click any item to generate its QR code; print individual or batch-select items for bulk QR printing.

- **Export** — Export the current dashboard view to Excel.

### 4.8 Setup Wizard // (not implemented yet)

*Admin-only, designed for first-time onboarding.*

A 5-step guided flow to bulk-import existing inventory:

| Step | Action |

|---|---|

| **1. Upload** | Drag-and-drop or file-select a CSV or Excel (.xlsx) file |

| **2. Map** | Auto-detected column mapping with manual override for each field |

| **3. Configure** | Set SKU prefix, starting number, and default values |

| **4. Preview** | Review mapped data with validation errors highlighted per row |

| **5. Import** | Bulk insert into the database |

Additional capabilities:

- Downloadable CSV/Excel template for correct formatting.

- Auto-calculate ABC classification from `unit_value × amount` when not provided.

- SKU auto-generation with configurable prefix and sequence.

### 4.9 Excel Export

Two export functions are implemented:

| Export Type | Source Page | Key Columns |
| --- | --- | --- |
| Transaction Logs | Output/Input Logs | Transaction ID, date/time, item code, vendor name/code, description, category, quantity, unit/total value, ABC curve, person, project, type |
| Dashboard Inventory | Dashboard | Code, vendor name/code, description, category, ABC, qty, initial, optimal, total value, status |

All exports are styled Excel files (.xlsx) with bold headers, grey fills, and auto-sized columns, generated via ExcelJS. A Project Items consumption export (per-project qty used, returned, unit value, total value) remains a roadmap item and is not implemented yet.

### 4.11 Profile Settings

- View organization name (read-only).

- Edit display name.

- Change password with validation: minimum 10 characters, at least 1 uppercase, 1 lowercase, 1 digit.

### 4.12 Management

*Admin-only.*

- **ABC Thresholds** — Set the low-stock percentage threshold per ABC classification (A, B, C).

- **Custom Project Label** — Rename the "Project" entity to match organizational terminology (e.g., "Job", "Work Order").

- **User Management** — Invite, manage roles, and remove users.

### 4.13 Configurations

*Master admin only.*

- **Outbound email** — Resend key, From address (used only with that key), a "Send email alerts" switch (stock alert emails only; invitations, sign-in links and password resets always send) and a list of alert email recipients, added and removed freely (up to 20).

- **Outbound SMS (Twilio)** — Account SID, Auth Token, From number, an on/off switch and a list of alert recipient numbers, added and removed freely (up to 20).

- **Alerts** — A grid choosing, per event (out of stock, low stock, overstock, back in stock, item added, item removed, checkout, return, restock), whether it alerts by email, SMS or both.

- **AI assistant** — Endpoint, model and API key of any OpenAI-compatible provider, and an on/off switch. The assistant answers questions about the organisation's inventory and cannot change data.

## 5. Data Model Summary

Better-auth owns the identity tables: `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`. Application tables are `items`, `transaction_logs`, `categories`, `locations`, `vendors`, `projects`, `settings`, `bug_reports`. The fork has no `profiles`, `plan_limits`, `organization_invitations` or `organization_settings` tables.

| Entity | Primary Key | Organisation-scoped | Notes |
| --- | --- | --- | --- |
| `organization` | `id` | — | Tenant root; `slug` has one unique constraint |
| `member` | `id` | Yes | Unique `(organization_id, user_id)`; creator role `master_admin`, default `member` |
| `invitation` | `id` | Yes | Partial unique `(organization_id, lower(email))` where `status = 'pending'` |
| `session` | `id` | Optional active org | `active_organization_id` FK to `organization`, `ON DELETE SET NULL` |
| `items` | `id` | Yes | Unique `(organization_id, item_code)`; `amount >= 0`; vendor/location composite FKs must match the same organisation |
| `transaction_logs` | `id` | Yes | `item_code` FK `(organization_id, item_code)` to `items` with `ON UPDATE CASCADE`; project composite FK must match the same organisation |
| `categories` | `id` | Yes | Unique `(organization_id, name)` |
| `locations` | `id` | Yes | Unique `(organization_id, name)`; active flag for retirement |
| `vendors` | `id` | Yes | Unique `(organization_id, name)` |
| `projects` | `project_id` | Yes | Unique `(organization_id, project_name)`; active flag |
| `settings` | `id` | Yes | Unique `(organization_id, key)`; JSON value per setting |
| `bug_reports` | `id` | Optional | Nullable `organization_id`; own-user submission, no list endpoint |

Every tenant table has `organization_id NOT NULL` referencing `organization` with `ON DELETE CASCADE`. Composite `(organization_id, ...)` foreign keys make cross-tenant references impossible at the database level; routes map unique conflicts to defined 400/409 responses. Migrations `0007` and `0008` carry preflight checks for existing dirty rows. Separate SQL `0001` adds the unique membership index, `0002` the per-organisation location-name index and `0003` the non-negative item amount check.

## 6. Security Model

| Layer | Implementation |
| --- | --- |
| **Data isolation** | API guards in `server/lib/` — `auth-surface-guard.ts`, `org-router.ts`, `org-write-guard.ts`, `org-role-guards.ts`, `org-roles.ts`, `trusted-origins.ts` — and `server/src/auth/access-control.ts`; no database row-level security. Tenant FK/unique constraints in `server/db/schema.ts` backstop writes. |
| **Authentication** | better-auth sessions signed with `BETTER_AUTH_SECRET`; sign-in, membership and active-organisation checks in `server/lib/auth-middleware.ts` and `orgRouter()`. |
| **API auth** | App-owned routes in `server/routes/auth.ts` (`/me`, `/invitations/accept`, `/organization/create`, password flows); `auth-surface-guard.ts` blocks Better Auth's reimplemented organisation-management paths; allowed origins come from `BETTER_AUTH_TRUSTED_ORIGINS`. |
| **Auth request limits** | `/api/auth` request bodies capped by `server/lib/auth-body-limit.ts`; Better Auth's rate limiter is always on, keyed on the Express-resolved client address, with tighter rules for sign-up and password-reset requests. No CAPTCHA. |
| **Spend and storage limits** | `server/lib/rate-limit.ts`, counted per API process: AI questions 10 a minute per member and 60 per organisation; invitations 30 an hour per member and 100 a day per organisation; organisations 10 a day per user; bug reports 10 an hour per user; stock alert messages 60 an hour and 200 a day per organisation and channel. Alerts over the limit are dropped and logged; the stock change still succeeds. An AI answer is cut off after 10 MB of provider stream. Totals, held in the database: a user can run at most 20 organisations (the ones they are master admin of), and an organisation keeps at most 500 bug reports (500 per user for reports filed outside one). |
| **Unique/conflict handling** | Duplicate lookup names and item codes return 409; pending invitations return 200 `already_pending` (expired pending rows are reissued); concurrent invitation accept returns 404; concurrent organisation slug conflict returns 400 `ORGANIZATION_ALREADY_EXISTS`. |
| **Password policy** | Minimum 10 characters, 1 uppercase, 1 lowercase, 1 digit; enforced on sign-up, admin user creation/password changes, password changes and resets by `server/lib/password-policy.ts`, Better Auth's `hooks.before` and the Express guard. |

## 7. Non-Functional Requirements

| Requirement | Implementation |

|---|---|

| **Responsive design** | Mobile + desktop layouts via Mantine responsive props |

| **Theme support** | Dark/light/system toggle via Mantine color scheme (`MantineProvider` with `defaultColorScheme="auto"`, `src/components/theme-toggle.tsx`) |

| **Notifications** | Toast messages via `@mantine/notifications` (`Notifications` mounted in `src/main.tsx`) |

| **Pagination** | All list views support configurable page sizes |

| **Caching** | React Query: 2-minute stale time, 10-minute garbage collection, refetch-on-focus disabled |

| **Deployment** | Self-hosted: one Express process serving the built SPA, plus PostgreSQL. A Compose file is provided, run with Kiri. |

| **Testing** | Vitest + Testing Library for unit tests |

| **Linting** | ESLint 10.x with React Hooks + React Refresh plugins |

| **Doc linting** | markdownlint-cli2 for documentation quality |
