# PostHog Event Taxonomy

## Naming and versioning policy

- Event names are snake_case.
- Event schema changes must be backward-compatible when possible.
- If a breaking property change is required, create a new event name.

## Canonical subscription plan values

Use only:

- `starter`
- `business`
- `enterprise`

## Required event properties (implemented events)

### `subscription_viewed`

- No required properties

### `plan_selected`

- `plan`: `starter | business | enterprise`

### `checkout_started`

- `plan`: `starter | business | enterprise`
- `billingPeriod`: `monthly | yearly`

### `trial_started`

- No required properties

### `scan_success`

- `scanType`: `input | output`
- `itemCount`: number
- Optional `scanDurationMs`: number

### `scan_failed`

- `errorType`: string
- Optional `scanType`: `input | output`

### `wizard_step_started`

- `step`: number
- `stepName`: string

### `wizard_step_completed`

- `step`: number
- `stepName`: string

### `wizard_completed`

- `totalSteps`: number
- `totalTimeSpentMs`: number

### `item_created`

- `itemCount`: number
- `hasImage`: boolean

## QA checks

For every event emitted in UI:

1. Verify event appears in PostHog Live Events.
2. Verify required properties are present and typed correctly.
3. Verify `plan` properties never use deprecated values (`free`, `pro`).
