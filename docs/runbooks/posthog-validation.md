# PostHog Validation Runbook

## Scope

Pre-release and regression validation for analytics instrumentation.

## Preconditions

- `VITE_POSTHOG_API_KEY` set to a non-placeholder key.
- App running in environment that can reach `VITE_POSTHOG_HOST`.

## Manual QA script

### Subscription flow

1. Open `/subscribe`.
2. Select each plan card.
3. Start checkout.

Expected events:

- `subscription_viewed`
- `plan_selected` with valid `plan`
- `checkout_started` with valid `plan` and `billingPeriod`

### Scanner flow

1. Perform successful scan.
2. Trigger failure scan case (unknown/out-of-stock).

Expected events:

- `scan_success`
- `scan_failed`

### Setup wizard flow

1. Start wizard.
2. Complete at least one step and finish.

Expected events:

- `wizard_step_started`
- `wizard_step_completed`
- `wizard_completed`

## Data quality checks

- `plan` values only: `starter`, `business`, `enterprise`
- Required properties present per `docs/reference/posthog-event-taxonomy.md`
- No events emitted when API key is placeholder/missing

## Debug tips

- Use browser DevTools network tab to inspect PostHog requests.
- Use PostHog Live Events for immediate confirmation.
- Clear local storage between tests when validating identity resets.
