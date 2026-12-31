# iCTRL screens and flow

Checked against `02c4b84` on 2026-12-23.

Routes come from `src/App.tsx`. Button names are the English ones in `src/i18n/locales/areas/`.

## How people arrive

| Way in | Lands on | Source |
| --- | --- | --- |
| Opens the address while signed out | `/`, the public landing page | `src/App.tsx` |
| Opens the address while signed in | `/`, the dashboard | `src/App.tsx` |
| Clicks "Self-host free" or "Sign in" on the landing page | `/login`, on the sign-up or sign-in tab | `src/pages/LandingPage.tsx` |
| Opens an invitation email | `/accept-invitation?invitation=<id>`, the same whether or not the address has an account | `server/routes/invitations.ts` |
| Opens the confirmation email after sign-up | `/`, signed in; an invited person returns to the invitation. In another browser than the one that signed up, `/login?token=<token>&confirmed=1` to choose a password first | `server/src/auth/index.ts`, `src/components/auth/AcceptInvitation.tsx` |
| Opens a sign-in link email | `/`, signed in | `server/src/auth/index.ts` |
| Opens a password reset email | `/login?token=<token>` | `src/pages/Login.tsx` |
| Follows a deep link while signed out | `/login`, then back to that page | `src/components/ProtectedRoute.tsx` |
| Session ends while working | `/login?expired=1`, then back to that page | `src/lib/api.ts` |

Alert emails and texts contain no link.

## Screens

"Any member" means a signed-in person with a role in the active organization.

| Route | Screen | Purpose | Who |
| --- | --- | --- | --- |
| `/` | Landing page | Present the product; lead to sign-in | Signed out |
| `/` | Inventory dashboard | See, search, filter, export and label items | Any member |
| `/login` | Sign in and sign up | Password, emailed link, reset request, new password | Everyone |
| `/accept-invitation` | Join your team | Sign in or sign up, see who invites you and to which organization, then join or leave | Invited person |
| `/create-organization` | Create your organization | Name and slug for the first organization | Signed in, no organization |
| `/scanner` | Scanner | Check out and return | Any member; `read_only` cannot save |
| `/locations` | Locations | List, add, edit and delete locations | Any member; `read_only` sees no actions |
| `/logs/input` | Input logs | Additions, restocks, returns, upward corrections | Any member; editing shows for administrators |
| `/logs/output` | Output logs | Checkouts, returns, downward corrections | Any member; editing shows for administrators |
| `/manage` | Management | Project name, thresholds, members | Menu shows it to administrators; see the note |
| `/assistant` | Assistant | Saved conversations, lookup tools, record cards, unsaved drafts, sharing, help and usage | Any member, including `read_only` |
| `/configurations` | Configurations | Email, SMS, alerts, AI and Sentry | `master_admin` |
| `/profile-settings` | Profile settings | Name, password, label sheet | Any member |
| `/admin` | None | Redirects to `/admin/accounts` | `admin`, `master_admin` |
| `/admin/accounts` | User Management in the admin frame | Same member list as Management | `admin`, `master_admin`; only `master_admin` sees the list |
| `/legal/terms` | Terms and Conditions | Read the terms | Everyone |
| `/legal/privacy` | Privacy Policy | Read the policy | Everyone |
| Any other path | Page not found | Go back or go home | Everyone |

Notes:

- `/manage` has no role guard in the router. A `user` or `read_only` member who types the address sees the page with its save buttons disabled.
- No menu links to `/admin/accounts`.
- No route in the table creates or edits items, projects, categories or vendors, or records a restock. See step 3 in [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md).
- On phones, a bottom bar shows Inventory, Scanner, Logs and Manage. Scanner is hidden there for `read_only`, but the desktop and side menus still show it.
- "Report a bug" is in the desktop account menu and, on phones, in the side menu.

## Main path

Check materials out to a project. This needs at least one item in stock and one active project.

1. Sign in. The dashboard opens.
2. Open Scanner. It starts in Checkout mode with the camera on.
3. Scan a label, or choose Manual and type a code, vendor code or description. A beep sounds and the item joins "Scanned items" with quantity 1.
4. Scan more items, or adjust quantities with the plus and minus buttons. A quantity cannot pass the stock on hand.
5. Choose the project. If only one is active, it is chosen automatically.
6. Press Complete Checkout. The server checks every line and saves all of them or none.
7. A message confirms the totals, and the list clears for the next batch.
8. The movement appears in "Output logs", and the dashboard shows the new quantities. Alerts go out in the background if any are turned on.

## Other paths

- **Return:** in Scanner, choose Return Items and scan one item. Pick the project that still holds it, set the quantity up to what is allocated, and press Confirm Return.
- **Undo a scan:** removing one item or pressing Clear All shows an Undo button for 6 seconds.
- **Switch mode:** changing between Checkout and Return clears the current list, with no undo.
- **Correct a log:** an administrator presses Edit in a log and changes the time. The project can change only on checkouts and returns.
- **Find low stock:** the dashboard banner links to `/?stock=low`. Closing the banner hides it until the tab closes.
- **Print labels:** press the QR button on one item, or choose Bulk QR Print, tick items and print them on the saved label sheet.
- **Export:** the dashboard exports the filtered items. Each log exports its filtered rows. Both cover only the rows the page loaded, at most 1,000.
- **Ask the AI:** when it is set up, every member sees a question box and an AI Assistant button on the dashboard. Answers stream with tool progress and record cards; drafts open prefilled Scanner forms and change nothing by themselves.
- **Assistant workspace:** Ctrl/Cmd+K opens `/assistant` with the question held in memory, never in the URL. A new conversation offers four suggested questions. Each turn sends saved conversation history to the server's lookup tools, streams text, record cards and draft cards, and saves cards and drafts with the answer. Chats are private by default; owners can share them read-only with active members of the same organization. The help text warns answers may be incomplete. Master admins see estimated aggregate monthly usage and cap, never chat content.
- **Draft from the assistant:** a checkout or return draft card opens `/scanner` with the project and cart or return item prefilled. Nothing is saved until the user presses the confirm button there. If the item, project or stock changed meanwhile, invalid parts are skipped and a notice asks the user to review the form. A record card link opens the dashboard with `/?q=<code>` or Locations with `?q=<name>`.
- **Invite someone:** a master admin opens Management, presses "Invite user", and picks an address and a role. The default role is "Read only".
- **Wrong account on an invitation:** the page explains it and offers "Sign out and use another account".
- **Cancel or go back:** dialogs close without saving. Pages keep no drafts.
- **Sign out:** protected pages lead to `/login`; `/` shows the landing page.

## What each click does

Errors from the server show the server's own message. A read that gets no answer stops after 15 seconds (`src/lib/api.ts`). Checkout, return and other stock or settings writes have no such limit, because a second try could repeat a write the server had finished.

| Action | Checked | While loading | Success | Error | Next screen |
| --- | --- | --- | --- | --- | --- |
| Sign in | Email shape; password of 6 or more characters; confirmed address | Button spinner | Session starts | Red alert above the form. With an unconfirmed address it says that a new link was sent | The requested page or `/` |
| Create account | Name, email, password rules ticked live | Button spinner | Account created and a notice to check the email | Red alert above the form | Stays. The emailed link signs in, then `/create-organization` opens. In another browser it asks for a password first |
| Send Magic Link | Server checks the address | Button spinner | "Check your email" replaces the button | Red alert above the form | Stays |
| Forgot password? | Email shape | The page's buttons spin | Same notice whether or not the account exists | Red alert | Stays |
| Set New Password | Password rules; both entries match | Button spinner | Green alert on the sign-in form | Red alert in the form | `/login` |
| Create organization | Name; slug of lowercase letters, numbers and hyphens | Button spinner | Organization created, caller is master admin | Red alert, for example when the slug is taken | `/` |
| Join (invitation) | Invited and confirmed address, expiry, inviter still an administrator; opening the link changes nothing | Button spinner | Membership created and made active | Red alert with the reason | `/` |
| Scan a code | 1.5 second repeat guard; must be an item code; stock above 0 | Camera pauses | High beep, green message, item listed | Low beep, red message | Stays |
| Complete Checkout | At least one item and a project; server checks stock | Button spinner, actions disabled | Green message with totals | Red message, stays until closed; list kept | Stays, list cleared |
| Confirm Return | Project and quantity within the allocation | Button spinner | Green message | Red message, stays until closed; form kept | Scanner, ready to scan |
| Save a location | Name present; server refuses a duplicate | Button spinner | Green message, dialog closes | Red message, stays until closed; dialog keeps the text | `/locations` |
| Delete a location | Confirmation; server refuses if items use it | Row disappears at once | Green message | Row returns; message names up to 5 items | `/locations` |
| Save a log edit | Valid time; project on checkouts and returns | Button spinner | Green message, dialog closes | Red message, stays until closed; dialog stays open | Same log |
| Export | Something to export | Button spinner | File downloads | Red message, stays until closed | Stays |
| Save the project name | Administrator; text changed | Button spinner | Saved on the button for 2 s | Red message, stays until closed | Stays |
| Save thresholds | 1 to 100, A at most B, B at most C | Button spinner | Saved on the button for 2 s | Reason under the fields, or a red message | Stays |
| Send Invitation | Address, role, not already a member | Button spinner | Message, dialog closes, list refreshes | Red message, stays until closed; dialog stays open | Stays |
| Change a role | Not yourself, not the master admin, one administrator left | Row controls disabled | Message | Old role returns with the reason | Stays |
| Remove a member | Confirmation; same rules as above | Row disappears at once | Message | Row returns with the reason | Stays |
| Save Configurations cards | Fields for each service; complete before turning on | Button spinner | Saved on the button for 2 s | Problem under the field, or a red message | Stays |
| Update Password | Current password; rules; both entries match | Button spinner | Saved on the button for 2 s, fields clear | Red message, stays until closed | Stays |
| Ask AI | A question; assistant set up; rate limit | Tool status while the answer streams | Text, record cards and draft cards appear as they arrive | The reason in red where the answer would be; Retry in the workspace | Stays |
| Review a draft from the assistant | Draft card; project and item still usable | Opens Scanner with project and items or return item prefilled | Scanner shows the prefilled form; nothing saved yet | Orange notice when details could not be prefilled | Stays on Scanner until the user confirms |
| Failed assistant turn | Chat open; provider failed | Spinner | Retryable error; question remains visible; nothing saved | Error message | Stays |
| Submit a bug report | Description; image up to 5 MB | Button spinner | Green message, dialog closes | Red message, stays until closed | Stays |

An invitation has two more outcomes. If the address is already invited, the dialog closes with a message. If the email could not be sent, the invitation is kept and the message says so.

## Empty, offline and error screens

| Situation | What shows | Path |
| --- | --- | --- |
| App starting | The mark on the page background, then the same mark with "Loading" | `index.html`, `src/components/common/LoadingScreen.tsx` |
| List loading | Grey placeholder rows | `src/pages/Dashboard.tsx` |
| No items | "No items in inventory", with no button | `src/pages/Dashboard.tsx` |
| Filters match nothing | "No items match your filters" and Clear filters | `src/pages/Dashboard.tsx` |
| No locations | "No locations yet. Add one to get started." | `src/pages/Locations.tsx` |
| No active projects | Orange note: "No active projects available for checkout." | `src/pages/Scanner.tsx` |
| Nothing to return | Orange note: the item has no active allocations | `src/pages/Scanner.tsx` |
| Camera refused or missing | Red note, with the manual field beside it | `src/components/scanner/BarcodeScanner.tsx` |
| Offline or server down at start | "Can't reach iCTRL" and Try again | `src/components/SessionLoadError.tsx` |
| List failed to load | A card with the reason and Try again, never an empty list | `src/components/common/LoadError.tsx` |
| Role not allowed | "No access" and Back to home | `src/components/ProtectedRoute.tsx` |
| Page crashed | "Something went wrong", Back to home and Reload | `src/components/common/ErrorBoundary.tsx` |
| New release while a tab is open | One automatic reload | `src/lib/staleChunk.ts` |
| Unknown address | "Page not found", showing the path | `src/pages/NotFound.tsx` |
| Maintenance | A static page the operator's proxy can serve | `public/maintenance.html` |

There is no offline mode. Scans are not queued, and a scanned list is lost if the page reloads.

## First-time setup

For the operator:

1. Set the environment, start the database and the app, and run the migrations ([DEPLOYMENT.md](../DEPLOYMENT.md)).
2. Check that account email works. Without it, nobody new can confirm an account, and reset and sign-in links never arrive.

For the first person:

1. Open the address, choose sign-up, create an account, and open the confirmation link in the email.
2. The app opens `/create-organization`. Type a name; the slug fills itself in and can be edited.
3. The dashboard opens with no items.
4. Add locations on the Locations page.
5. Add categories, vendors, projects and items through the API, until the screens in [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) exist. `bun run db:seed` adds six sample categories for development only.
6. In Management, set the project name and thresholds, then invite members.
7. In Configurations, turn on email, SMS, alerts, the AI assistant or Sentry if wanted.

The setup wizard in [PRD.md](PRD.md) would replace step 5 for items.

## Open questions

- Where should creating items, projects, categories and vendors live: the dashboard, Management, or new pages?
- Where should a restock be recorded: in Scanner as a third mode, or on the item?
- What should the empty dashboard offer a new organization as its first action?
- Should Scanner be hidden or disabled for `read_only` on every menu?
- Should `/manage` refuse members who cannot save anything there?
- Is `/admin/accounts` still needed, since Management shows the same list?
- Should people in several organizations get a switcher?
- Should alert emails link to the item or the dashboard?
- Should a scanned list survive a reload or a lost connection?
