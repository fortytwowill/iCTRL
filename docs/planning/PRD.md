# iCTRL product requirements

Checked against `02c4b84` on 2026-12-23.

This document says what the product does and should do. Some of it is not built. What works today, feature by feature, is recorded only in [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).

## Name and idea

InventoryCTRL (iCTRL) is a self-hosted, open-source inventory system for small and medium businesses that use up materials on projects instead of selling them over a counter. A team checks items out to a project by scanning a code, returns what was not used, and keeps a ledger of every movement.

It is a fork of InventoryCtrl, a hosted product. The fork removed billing, plan limits, analytics and the hosted backend ([TRD.md](TRD.md), "What the fork replaced"). It is MIT licensed (`LICENSE`).

## Who uses it and what they need

The people below come from the earlier version of this document. The roles come from `shared/org-roles.ts`.

| Person | What they need | Usual role in iCTRL |
| --- | --- | --- |
| Operations or warehouse manager in a business of 5 to 100 people (construction, maintenance, field service, HVAC, electrical, plumbing, landscaping) | Restock before critical materials run out; know which materials went to which job, how much came back, and what it cost | `admin` or `master_admin` |
| Company owner or founder | See inventory cost per project | `master_admin` |
| Warehouse staff | Scan items out and back in quickly on a phone | `user` |
| Someone who only needs to look | See the dashboard and logs without changing anything | `read_only` |
| Operator who hosts iCTRL | Install, configure, back up and upgrade it | None: works on the server, not in the app |

Decision criteria recorded in the earlier version: no licence fee per user or per plan, scanning that works on a phone, and exports usable for accounting and client billing.

## Problem today

These businesses buy materials in bulk, store them, and use them across several active projects. At the end of a project they need to know what was used and what it cost, so that they can bill the client.

The earlier version of this document says that inFlow Inventory, Zoho Inventory, Cin7, Fishbowl and NetSuite assume stock leaves as a sale, so teams fall back on spreadsheets, paper logs or costly customization. That comparison has no source in the repository. Treat it as the owner's view.

## Features (most to least important)

The order is inferred from the problem statement above and the main navigation in `src/components/layout/AppLayout.tsx`. The owner has not confirmed it.

| # | Feature |
| --- | --- |
| 1 | Check items out to a project, up to 200 lines at once |
| 2 | Return items from a project |
| 3 | Create, edit, restock and delete items |
| 4 | Create, edit, deactivate and delete projects |
| 5 | Inventory dashboard with search, filters, stock status and totals |
| 6 | Input and output logs with filters and limited corrections |
| 7 | Accounts, organizations, invitations and roles |
| 8 | Locations |
| 9 | Categories and vendors |
| 10 | CSV export of the dashboard and the logs |
| 11 | QR labels for items, printed one at a time or in bulk |
| 12 | Stock alerts by email and SMS |
| 13 | Low-stock thresholds and a custom name for "Projects" |
| 14 | English, French and Spanish, light and dark mode |
| 15 | Read-only AI assistant: saved, searchable chats, read-only inventory answers and same-organization sharing |
| 16 | Sentry error reporting and in-app bug reports |
| 17 | Setup wizard that imports existing inventory |
| 18 | Project consumption export |

Check the implementation plan before relying on any of these. Features 17 and 18 are requirements for later.

### Accounts and organizations

- Sign in by email and password or by an emailed link. A new account must confirm its email address from a mailed link before anyone can use it. Sign-up is open to anyone who can reach the server; there is no setting that closes it (`server/src/auth/index.ts`).
- A new password needs at least 10 characters, one uppercase letter, one lowercase letter and one number (`shared/password.ts`).
- A person with no organization is sent to `/create-organization`. The creator becomes `master_admin`.
- An organization name is at most 100 characters. Its slug is 1 to 64 lowercase letters, numbers and inner hyphens, and is unique on the server.
- The API lets a person belong to several organizations. No screen lists them, switches between them, or creates a second one.

### Roles

| Role | Change inventory data | View dashboard and logs | Change thresholds and project name | Manage users | Configurations |
| --- | --- | --- | --- | --- | --- |
| `master_admin` | Yes | Yes | Yes | Yes | Yes |
| `admin` | Yes | Yes | Yes | Through the API; the screen is for `master_admin` | No |
| `user` | Yes | Yes | No | No | No |
| `read_only` | No | Yes | No | No | No |

- The organization's creator is the only `master_admin`. The role cannot be assigned, changed or removed.
- Only `admin`, `user` and `read_only` can be assigned.
- An organization always keeps at least one administrator. Nobody can change their own role or remove themselves.
- The server decides access. Route guards in the browser are a convenience. The full matrix is in [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md).

### Invitations

- An administrator invites by email with an assignable role. The link lasts 7 days.
- There is one pending invitation for each address in an organization. Inviting the same address again reports that it is already pending. An expired one is reissued.
- Only the account with the invited address can accept, and that address must be confirmed. Creating an organization and inviting need a confirmed address too.
- An invitation stops working when its sender is removed or is no longer an administrator.

### Items

| Field | Rule |
| --- | --- |
| `item_code` | Required. Unique in the organization, ignoring case. Cannot be `.` or `..` |
| `description`, `category` | Text, empty by default. The category is a name, not a link to the categories table |
| `vendor_id`, `vendor_code` | Optional. The vendor must belong to the same organization |
| `location_id` | Optional. The location must belong to the same organization |
| `amount` | Whole number, 0 or more. Quantity on hand |
| `initial_quantity` | Whole number. Defaults to the opening amount |
| `restock_level` | Whole number. Cannot exceed `optimal_inventory` when that is above 0 |
| `optimal_inventory` | Whole number. Target stock. 0 means not set |
| `reorder_point` | Optional whole number. Stored, but no rule or screen uses it |
| `unit_value` | Whole number. Cents cannot be stored |
| `abc_curve` | `A`, `B` or `C`. Default `C` |

### Ledger rules

- Every stock change writes a row to `transaction_logs` in the same database transaction as the change.
- Six entry types exist: `added_item`, `restock`, `return`, `checkout`, `adjustment_in` and `adjustment_out` (`shared/entry-types.ts`).
- Quantity, item code and entry type can never be edited. Only the project and the time can. A stock mistake is corrected with a new movement.
- A checkout needs a project and enough stock. If one line fails, the whole batch fails.
- A return needs a project and cannot exceed what is still checked out to it.
- Moving a checkout or return to another project is refused when it would leave a project with more returned than checked out.
- Changing an item's amount requires the amount last loaded. If the stock changed since, the server refuses with 409.
- An item with any movement beyond its opening entry cannot be deleted. A project with ledger history cannot be deleted; it is marked inactive.

### Stock status and alerts

An item gets the first status that fits (`shared/stock.ts`):

1. Out of stock: the amount is 0.
2. Low: the amount is at or below `optimal_inventory` multiplied by the class threshold. Defaults are A 10%, B 15% and C 20%.
3. Overstock: the amount is above `optimal_inventory`.
4. In stock: everything else.

An item with stock and no optimal level therefore shows as overstock. Thresholds are 1 to 100, and A cannot exceed B, nor B exceed C.

Nine events can send an alert by email, SMS or both: out of stock, low stock, overstock, back in stock, item added, item removed, checkout, return and restock. Every rule is off until a master admin turns it on. SMS alerts are always in English; emails use the saved language of a member, and the master admin's language for other addresses.

An organization with its own Resend key chooses its alert email recipients freely. Without one, alert emails leave on the deployment's mail account and go only to the organization's own members; other saved addresses are skipped.

### Scanning and labels

- The camera reads QR, Code 128, Code 39, EAN-13, EAN-8, UPC-A and UPC-E. Typing a code by hand also works.
- The same code is ignored for 1.5 seconds after a scan. A high beep means success and a low beep means an error.
- Item labels hold the text `Item code: <code>`. A plain barcode that holds only the code also works.
- Five Avery sheets are built in (5160, 5163, 5167, 5164 and L7160), plus a custom size saved for each person.

### CSV export

UTF-8 files with comma separators. Text that a spreadsheet would run as a formula gets a leading apostrophe.

- **Logs:** transaction ID, date, time, item code, vendor name and code, description, category, quantity, unit value, total value, ABC class, person, project and type. The project column uses the organization's own name for projects.
- **Dashboard:** code, vendor name and code, description, category, ABC class, quantity, initial and optimal quantity, total value and status.

### Limits

| Limit | Value | Path |
| --- | --- | --- |
| Checkout batch | 200 lines | `server/routes/inventory.ts` |
| Text | 100 characters for item and vendor codes, 200 for names (display names included) and categories, 2,000 for descriptions, addresses, contact details and picture addresses | `shared/limits.ts` |
| List responses | 1,000 rows for items, logs, members and each lookup list | `server/routes/inventory.ts`, `server/routes/users.ts` |
| Organizations owned by one person | 20 in total, 10 creation requests a day | `server/routes/auth.ts`, `server/lib/rate-limit.ts` |
| Invitations | 30 an hour for each member, 100 a day for each organization | `server/lib/rate-limit.ts` |
| AI questions | 10 a minute for each member with 2 running; 60 a minute for each organization with 6 running | `server/lib/rate-limit.ts` |
| AI snapshot | 200 characters for each value, 120,000 for all items and 40,000 for each other section | `server/routes/ai.ts` |
| AI answer | 60 seconds and 10 MB of provider stream | `server/routes/ai.ts`, `server/lib/ai-provider.ts` |
| AI monthly tokens (planned) | 1,000,000 per organization by default; master admin can configure. Provider-reported tokens or labeled estimates | Planned `ai_usage_monthly` |
| Alert messages | 60 an hour and 200 a day, for each organization and channel; the stock changes of one member can use 45 and 150 of them | `server/lib/rate-limit.ts` |
| Password sign-ins | 30 attempts an hour for each address; browsers that have signed in to the account before have 30 of their own | `server/lib/rate-limit.ts` |
| Account mail | 5 reset, 5 confirmation and 5 sign-in links an hour for each address from one network address, 15 of each from all of them; a browser that has signed in to the account before has 5 of each of its own; 60 an hour and 200 a day from one network address to all addresses; more are dropped without telling the caller | `server/lib/rate-limit.ts` |
| Mail for organizations on the deployment's account | 500 a day for all organizations together, set with `ORGANIZATION_MAIL_DAILY_LIMIT`; a fifth of that for the organizations of one owner, set with `ORGANIZATION_MAIL_OWNER_DAILY_LIMIT`, of which alerts can use half; owners who registered in the last 7 days share one such part | `server/lib/rate-limit.ts` |
| Alert recipients | 20 for each channel | `shared/alerts.ts` |
| Bug reports | 10 an hour and 100 stored for each person; 500 stored for each organization | `server/routes/bug-reports.ts` |
| Bug report screenshots | 5 MB each, 50 MB in total for each person, 2 GB in total for the server | `server/routes/bug-reports.ts` |

The rate limits are counted in the memory of one server process, so a restart resets them. The totals (20 organizations, 100 and 500 reports, 50 MB, 2 GB) are checked in the database.

### Setup wizard

A requirement for later. The earlier version of this document specifies an administrator-only flow in five steps:

1. Upload a CSV or `.xlsx` file.
2. Map columns, detected automatically and correctable by hand.
3. Configure the item code prefix, the starting number and default values.
4. Preview the rows with errors marked on each one.
5. Import in bulk.

It also asks for a downloadable template, an automatic ABC class from `unit_value` multiplied by `amount` when none is given, and generated item codes.

### Project consumption export

A requirement for later. It should export, for one project, the quantity used, quantity returned, unit value and total value of each item. Today the closest option is to filter the output log by project and export it.

## Out of scope

- Billing, subscriptions and plan limits. They were removed in the fork.
- Product analytics. `src/i18n/locales/areas/public.ts` tells users there is none.
- Selling to customers: sales orders and point of sale. Inferred from the problem statement above.
- An AI assistant that changes data. The model gets read-only lookup tools and draft tools that only prepare unsaved Scanner forms; `server/lib/ai-tools.ts` never writes inventory data.

Purchase orders, bundles, serial and batch tracking, and reports once had menu links with no page behind them (`src/components/layout/AppLayout.tsx`). Whether they are out of scope or postponed is not decided.

## AI assistant

- Every member, including `read_only`, can use the dashboard card, dashboard dialog and `/assistant` workspace for saved, searchable private conversations and inventory questions.
- Each turn runs one tool loop: the model calls permission-filtered tools scoped to the organization, the server streams tool progress, record cards (items, locations, projects, movements) and plain-text answers. Read-only roles get lookup tools only.
- Draft tools prepare a checkout or return as an unsaved card. A draft opens the normal Scanner flow prefilled; nothing is saved until the user confirms there.
- Conversations stay private unless the owner shares one with active members of the same organization. Recipients can read persisted cards and drafts, but cannot rename, delete, reshare or add turns.
- The default monthly cap is 1,000,000 tokens per organization. Master admins see estimated aggregate usage and the cap, including in-progress reservations; prompts, answers and per-user details stay hidden.

## Success signal

**Stock on screen matches stock on the shelf: at least 95% of counted items are right, three months in a row.**

Working target, chosen on 2026-12-23 and not yet measured. Change it here once real use shows it is wrong.

- **How to measure:** each month, count 50 items picked at random and compare each with `items.amount` before correcting anything. Right means the same number.
- **Why this one:** alerts, project costs and client bills are only as good as the quantities. If people skip scanning, this number drops first.
- **First milestone:** a new organization adds an item and a project, checks the item out and returns part of it, all on screen. This is not possible yet; see [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).

## User stories

- As warehouse staff, I want to scan several items and check them out to one project, so that the job's materials are recorded in one step.
- As warehouse staff, I want to type a code when the camera fails, so that I can keep working.
- As warehouse staff, I want to return unused items from a project, so that stock and project use are both right.
- As a manager, I want to see what is low or out of stock, so that I can reorder in time.
- As a manager, I want an email or text when stock runs low, so that I do not have to keep checking.
- As a manager, I want to know who took an item, for which project and when, so that I can resolve differences.
- As a manager, I want to export logs to CSV, so that I can prepare a client's bill.
- As a manager, I want to add an item or a project on screen, so that I do not need a developer.
- As a manager, I want to record a delivery on screen, so that stock goes up when goods arrive.
- As a manager, I want to import my spreadsheet, so that I can start without retyping it.
- As an owner, I want one export of what a project consumed and its cost, so that I can bill it.
- As a master admin, I want to invite people with a role, so that each person has the right access.
- As a viewer, I want to look without being able to change anything, so that mistakes are impossible.

## Open questions

- Should the screens for items, projects, restocking, categories and vendors come before the setup wizard?
- Is the feature order above right?
- Should `unit_value` hold cents? `docs/archive/MIGRATION_PLAN.md` lists this as known and not fixed.
- What currency are values in? The dashboard always prints `$` (`src/components/dashboard/formatMoney.ts`).
- Is `reorder_point` meant to drive a rule, or should it go?
- Should an item with no optimal level show as overstock?
- Should `admin` manage users on screen, as the API allows, or only `master_admin`?
- Are purchase orders, bundles, serial and batch tracking and reports postponed or dropped?
- Should an operator be able to close public sign-up?
