# iCTRL back-end schema

Checked against `02c4b84` on 2026-12-23.

The source is `server/db/schema.ts`. It defines 17 tables, counted by its `pgTable` calls and matched by 17 `CREATE TABLE` statements in `server/drizzle/`.

## What the app stores

| Thing | Table |
| --- | --- |
| A person's account | `user` |
| A signed-in browser | `session` |
| A sign-in method and password hash | `account` |
| A reset or sign-in token | `verification` |
| A company using iCTRL | `organization` |
| A person's role in a company | `member` |
| A pending or accepted invitation | `invitation` |
| The name of a person who was removed | `former_members` |
| A supplier | `vendors` |
| An item category | `categories` |
| A warehouse or store | `locations` |
| A job that uses materials | `projects` |
| A stocked item | `items` |
| A stock movement | `transaction_logs` |
| One setting of a company | `settings` |
| A bug report | `bug_reports` |

Better Auth owns the first seven. Change them through its configuration in `server/src/auth/index.ts`, not by hand.

## Tables

Every `id` is text. Times are `timestamp with time zone`. "Required" means the column is `NOT NULL`. In the first seven tables, `created_at` and `updated_at` are required and are left out below.

### Accounts

`user`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `name` | text | Yes | Display name |
| `email` | text | Yes | Unique |
| `email_verified` | boolean | Yes | Default false. Must be true to sign in or accept an invitation |
| `image` | text | No | |
| `role` | text | No | Account role: `user` or `platform_admin`. Not the organization role |
| `banned` | boolean | No | Default false |
| `ban_reason` | text | No | |
| `ban_expires` | timestamp | No | |
| `label_format` | text | No | Label sheet size, as JSON |
| `language` | text | No | `en`, `fr` or `es` |

`session`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `token` | text | Yes | Unique. SHA-256 of the token in the cookie; the raw value is never stored |
| `expires_at` | timestamp | Yes | |
| `user_id` | text | Yes | Links to `user` |
| `active_organization_id` | text | No | Links to `organization`; emptied if the organization is deleted |
| `ip_address`, `user_agent` | text | No | |
| `impersonated_by` | text | No | |

`account`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `account_id`, `provider_id` | text | Yes | |
| `user_id` | text | Yes | Links to `user` |
| `password` | text | No | Hash |
| `access_token`, `refresh_token`, `id_token`, `scope` | text | No | For social login, which is not configured |
| `access_token_expires_at`, `refresh_token_expires_at` | timestamp | No | |

`verification`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `identifier`, `value` | text | Yes | |
| `expires_at` | timestamp | Yes | |

### Organizations

`organization` has `created_at` but no `updated_at`. The same is true of `member` and `invitation`.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `name` | text | Yes | Up to 100 characters, checked in the API |
| `slug` | text | Yes | Unique |
| `logo`, `metadata` | text | No | No screen uses them |

`member`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `organization_id` | text | Yes | Links to `organization` |
| `user_id` | text | Yes | Links to `user`. Unique together with the organization |
| `role` | text | Yes | Column default `member`, which may only read; the app always writes one of its four roles |

`invitation`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key, and the code in the emailed link |
| `organization_id` | text | Yes | Links to `organization` |
| `email` | text | Yes | One pending row for each address in an organization, ignoring case |
| `role` | text | No | |
| `status` | text | Yes | Default `pending`, then `accepted` |
| `expires_at` | timestamp | Yes | 7 days after sending |
| `inviter_id` | text | Yes | Links to `user` |

### Inventory

`vendors`, `categories`, `locations`, `projects`, `items` and `settings` have a required `organization_id`, `created_at` and `updated_at`. `transaction_logs` has a required `organization_id` and `created_at`.

| Table | Field | Type | Required | Notes |
| --- | --- | --- | --- | --- |
| `vendors` | `id` | text | Yes | Primary key |
| `vendors` | `name` | text | Yes | Unique in the organization. The API also ignores case |
| `vendors` | `contact_info` | text | No | |
| `categories` | `id` | text | Yes | Primary key |
| `categories` | `name` | text | Yes | Unique in the organization. The API also ignores case |
| `categories` | `description` | text | No | |
| `locations` | `id` | text | Yes | Primary key |
| `locations` | `name` | text | Yes | Unique in the organization. The API also ignores case |
| `locations` | `address` | text | No | |
| `locations` | `is_active` | boolean | Yes | Default true |
| `projects` | `project_id` | text | Yes | Primary key |
| `projects` | `project_name` | text | Yes | Unique in the organization. The API also ignores case |
| `projects` | `is_active` | boolean | Yes | Default true |

`items`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key. The API uses `item_code` instead |
| `item_code` | text | Yes | Unique in the organization, both exactly and ignoring case |
| `description`, `category` | text | Yes | Default empty |
| `vendor_code` | text | No | |
| `vendor_id` | text | No | Links to `vendors` |
| `location_id` | text | No | Links to `locations` |
| `amount` | integer | Yes | Default 0. The database refuses a negative value |
| `initial_quantity`, `restock_level`, `optimal_inventory`, `unit_value` | integer | Yes | Default 0 |
| `reorder_point` | integer | No | Stored but unused |
| `abc_curve` | text | Yes | Default `C`. The API accepts only `A`, `B` or `C` |

`transaction_logs`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `item_code` | text | Yes | Links to `items` through the organization and code |
| `project_id` | text | No | Links to `projects` |
| `user_id` | text | No | Who did it |
| `quantity` | integer | Yes | Always positive; the entry type gives the direction |
| `transaction_type` | text | Yes | `restock` adds stock, `checkout` removes it |
| `entry_type` | text | No | Empty only on rows older than the column |

| `entry_type` | `transaction_type` | Counts for a project |
| --- | --- | --- |
| `added_item` | `restock` | No |
| `restock` | `restock` | No |
| `return` | `restock` | Yes |
| `checkout` | `checkout` | Yes |
| `adjustment_in` | `restock` | No |
| `adjustment_out` | `checkout` | No |

Write both type columns with `ledgerEntry()` from `shared/entry-types.ts`.

**`former_members`**: the organization, the person and the name they had when they were removed. The logs and the assistant show that name for their movements, so a later rename of the account does not change them. It is ignored while the person is a member again. For people removed before migration 0015, it holds the name from the day of the migration.

**`transaction_log_history`**: what a ledger row said before each edit or delete, including changes cascaded from an item rename or a deleted project or account. Database triggers write it; the app can read it and cannot change it. It goes only when the organization is deleted. History starts when migration 0014 is applied, and no screen shows it.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `organization_id` | text | Yes | Links to `organization` |
| `log_id` | text | Yes | The `transaction_logs` row; no foreign key, so it outlives the row |
| `operation` | text | Yes | `update` or `delete` |
| `changed_by` | text | No | The signed-in person; empty for changes made outside a request |
| `changed_at` | timestamp | Yes | |
| `old_row` | jsonb | Yes | The row before the change |
| `new_row` | jsonb | No | The row after an update |

### AI assistant

Four organization-owned tables. Every row carries `organization_id`; RLS restricts access to the organization. Routes additionally enforce owner or active-share access. Removing a member revokes their shares.

| Table | Holds | Notes |
| --- | --- | --- |
| `ai_conversations` | `id`, `organization_id`, `owner_user_id`, `title`, `created_at`, `updated_at` | Owner/org listing index |
| `ai_messages` | `id`, `organization_id`, `conversation_id`, `sequence`, `role`, `content`, `data`, `created_at` | Only `user` and `assistant`; unique conversation/sequence; `data` is nullable jsonb holding the assistant turn's cards, card count and drafts |
| `ai_conversation_shares` | `id`, `organization_id`, `conversation_id`, `shared_with_user_id`, `created_at` | Unique conversation/recipient; composite constraint prevents cross-org references |
| `ai_usage_monthly` | organization, UTC month, cap, reserved, input/output and estimated tokens | One row per organization/month; atomic reservation; aggregate only |

### Settings and reports

`settings` has `id`, `key` (required) and `value` (JSON text). A key is unique in an organization. The Resend key, Twilio token and AI key inside `value` are encrypted (`server/lib/secret-box.ts`); rows saved before that hold plain text until `bun run db:seal-settings` runs.

| Key | Holds | Who can read it |
| --- | --- | --- |
| `projectLabel` | The name shown for "Projects" | Any member |
| `abcThresholds` | Percentages for A, B and C | Any member |
| `email` | Resend key, From address, switch, recipients | `master_admin`, without the key |
| `sms` | Twilio account, token, number, switch, recipients | `master_admin`, without the token |
| `alerts` | Email and SMS choice for each event | `master_admin` |
| `ai_assistant` | Endpoint, model, key, switch | `master_admin`, without the key |
| `sentry` | DSN | Any member |

`bug_reports`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | text | Yes | Primary key |
| `organization_id` | text | No | Empty when the reporter has no organization |
| `user_id` | text | No | |
| `title`, `description` | text | Yes | Up to 200 and 5,000 characters, cut by the API |
| `page_url` | text | No | |
| `screenshot_mime`, `screenshot_data` | text | No | The image is stored as base64 text |
| `screenshot_size` | integer | No | Bytes |
| `created_at` | timestamp | Yes | |

### Migrations with checks

- `0002` adds the unique location name. It stops if an organization already has two locations with the same name, so rename or merge them first.
- `0005` converts times using the database's current time zone. If that zone changed over the years, convert older rows separately.
- `0007`, `0008` and `0009` check existing rows first and stop, before changing anything, if a row breaks the new rule.

## Relationships

- One user has many sessions, sign-in methods and memberships.
- One organization has many members, invitations, vendors, categories, locations, projects, items, movements and settings.
- One vendor or location has many items. An item has at most one of each.
- One item has many movements. Renaming its code updates them.
- One project has many movements. A movement has at most one project.
- An item's category is matched by name, with no database link. Renaming a category through the API renames it on its items.

The links from items to vendors and locations, and from movements to items and projects, include `organization_id`. The database therefore refuses a link between two organizations.

## Who owns each record

- Inventory data and settings belong to the organization, not to the person who typed them.
- `user`, `session` and `account` belong to the person. One person can be in several organizations.
- The server takes the organization from the session, never from the request.
- PostgreSQL row-level security enforces organization isolation; the guards in `server/lib/` enforce roles.

## Database roles and row-level security

The server logs in as `ictrl_app`, which holds no table privileges and may only switch, for one transaction, to one of two group roles. The policies are in `server/db/rls.ts` and are applied by `bun run db:migrate`, which also lets no other ordinary login connect to the database.

| Handle | Role | Sees |
| --- | --- | --- |
| `db` | `ictrl_org` | One organization: the one `requireOrg` put the request in. Without one, every statement is refused. |
| `accountDb` | `ictrl_account` | The identity tables across organizations, for sign-in, joining, switching and bug reports. No inventory data. |

| Tables | `ictrl_org` | `ictrl_account` |
| --- | --- | --- |
| `items`, `transaction_logs`, `projects`, `categories`, `vendors`, `locations`, `settings`, `former_members` | Own organization | Nothing |
| `member`, `invitation` | Own organization | All |
| `transaction_log_history` | Read: own organization | Nothing |
| `user` | Read: own members and authors in own log | All |
| `organization`, `session`, `account`, `verification`, `bug_reports` | Nothing | All |

This stops a query that forgot its organization filter. It does not stop SQL injection, because injected SQL can change the setting.

## Login

- **Sign up:** email, name and password. Better Auth creates `user` and `account` rows and mails a confirmation link. Opening it confirms the address and starts the first session. The password is kept only when the link is opened in the browser that signed up, or in one that has since tried to sign in with it. Elsewhere it is deleted, and the person chooses one on the page that opens.
- **Sign in:** password, or an emailed link. An emailed link also creates an account when the address has none. If a sign-in link is used before the address of a password account was confirmed, Better Auth deletes that password and ends the other sessions. The person then sets a new password through "Forgot password?".
- **First organization:** a new session starts in the person's oldest membership. With none, the app asks for an organization.
- **Recovery:** an emailed link opens a form for a new password and works for 1 hour. Saving ends every session.
- **Change password:** needs the current one and ends the other sessions.
- **Removed member:** the next request to organization data answers 403, even if the session is still open.

## Who can view, create, edit and delete

This is what the API allows. "All" means all four roles; "writers" means `master_admin`, `admin` and `user`; "admins" means `master_admin` and `admin`. The server compares roles ignoring case, spaces and hyphens. A role it does not know may only read.

| Record | View | Create | Edit | Delete |
| --- | --- | --- | --- | --- |
| Items | All | Writers | Writers | Writers, if there is no movement beyond the opening entry |
| Movements | All | Writers, only through a stock action | Admins, project and time only | Nobody; an opening entry goes with its item |
| Projects | All | Writers | Writers | Writers, if there is no ledger history |
| Categories, vendors, locations | All | Writers | Writers | Writers, if no item uses it |
| Project name and thresholds | All | Admins | Admins | Nobody |
| Email, SMS, alert and AI settings | `master_admin` | `master_admin` | `master_admin` | `master_admin` can clear them |
| Sentry DSN | All | `master_admin` | `master_admin` | `master_admin` can clear it |
| Members | Admins | By accepting an invitation | Admins, role only | Admins |
| Invitations | Admins | Admins | Nobody | Admins |
| Organization | Members see its name | Any signed-in person | Nobody | Nobody |
| Own name, language, label sheet | Self | At sign-up | Self | Nobody |
| Bug reports | Nobody | Any signed-in person | Nobody | Nobody |
| Asking the AI assistant | All | Not applicable | Not applicable | Not applicable |
| Assistant chats | Owner and active same-org share recipients | Owner | Owner | Owner; deleting chat cascades messages and shares |

The screens are stricter in one place: only the master admin sees member management.

Nobody can change or remove the master admin, themselves, or the last administrator.

An account with the `platform_admin` role can also use Better Auth's admin endpoints, which list, ban and remove accounts. That role is separate from any organization.

## When things are deleted

| Deleted | What happens to the rest |
| --- | --- |
| Item | Its opening entry goes too. Refused when it has other movements |
| Project | Refused with ledger history. Mark it inactive |
| Category, vendor or location | Refused while an item uses it |
| Member | Only the membership goes, with their pending invitations. The account and the history stay, and their movements keep the name they had |
| Member made non-administrator | Their pending invitations are cancelled |
| Invitation | Cancelling removes the row. An accepted one stays |
| User, by a platform administrator | Sessions, sign-in methods, memberships and invitations they sent go. Movements and bug reports stay without a name |
| Organization | No route does this. In the database it would remove everything the organization owns |

Nothing is deleted on a schedule by application code. There is no trash and no undo. Recovery means restoring a backup.

## Open questions

- Should `unit_value` hold cents? That needs a migration and a currency decision.
- Should `items.category` become a link to `categories`?
- Should people be able to delete their account, or a master admin the organization?
- What happens to an organization when its master admin leaves? The role cannot be passed on.
- How long should movements, sessions and bug reports be kept?
- Should the app warn people that a sign-in link opened before confirming the address removes the password they signed up with?
- Who should read bug reports, and where?
- Should `reorder_point`, `logo` and `metadata` stay?
