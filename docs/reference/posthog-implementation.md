# PostHog Implementation Reference

## Initialization

- File: `src/lib/analytics.ts`
- Entry point: `initPostHog()` called in `src/App.tsx`

Initialization guard:

- Analytics runs only when `VITE_POSTHOG_API_KEY` is present and not a placeholder.
- Placeholder keys (empty, `phc_example_key`, `your_posthog_api_key_here`) disable event emission.

## Environment variables

- `VITE_POSTHOG_API_KEY`
- `VITE_POSTHOG_HOST` (default `https://app.posthog.com`)

## Identity strategy

Implemented in `src/contexts/AuthContext.tsx`:

- On authenticated user/profile:
- `identifyUser(user.id, { email })`
- `setUserProperties({ role, organization_id })`

- On sign out or no user:
- `resetAnalyticsIdentity()`

## Event emission points currently used

- `src/pages/Subscribe.tsx`
- `subscription_viewed`
- `plan_selected`
- `checkout_started`
- `trial_started`

- `src/pages/Scanner.tsx`
- `scan_success`
- `scan_failed`

- `src/pages/SetupWizard.tsx`
- `wizard_step_started`
- `wizard_step_completed`
- `wizard_completed`
- `item_created`

## Declared but currently unused helpers

`src/lib/analytics.ts` exports additional helpers for login, logout, dashboard, logs, filters, exports, and subscription lifecycle events that are not yet emitted by active page flows.

## Privacy and consent baseline

Current behavior:

- No explicit UI opt-in prompt.
- Analytics can be disabled by omitting/placeholder API key.

Recommended extension:

- Add user-level analytics opt-out control in settings and wire to `posthog.opt_out_capturing()`.
