# Subscription Strategy

## Purpose

Document the current commercial packaging model and how it maps to enforced system limits.

## Canonical plans

Plans used by runtime code and migrations:

- `starter`
- `business`
- `enterprise`

Lifecycle states used for access gating:

- `pending`
- `trial`
- `expired`

## Display pricing (current runtime UI)

From `src/pages/Subscribe.tsx`:

- Starter: 59.99 USD/month
- Business: 99.99 USD/month
- Enterprise: 149.99 USD/month

## Enforced limits (database source of truth)

From `supabase/migrations/20260611000000_update_plan_tiers_and_enforce_capacity.sql` and `supabase/migrations/20260612000000_trial_expiry_lock_and_notifications.sql`:

- Trial: max 5 users, max 200 items
- Starter: max 5 users, max 200 items
- Business: max 25 users, max 700 items
- Enterprise: unlimited users and items

## Enforcement points

- DB triggers for item and profile insert capacity
- Invite flow limit checks (active users + pending invitations)
- Frontend gating via `get_effective_plan` and `/subscribe` route

## Operational policy

When docs/UI/migrations differ:

1. Limits are authoritative in latest applied migration.
2. Display pricing is authoritative in deployed frontend.
3. Any mismatch must be resolved in the same release.

## Related docs

- `docs/reference/stripe-billing-flow.md`
- `docs/reference/environment-variables.md`
- `docs/ARCHITECTURE.md`
