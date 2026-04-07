-- Fix get_effective_plan_for_org to check cancel_at_period_end + current_period_end
-- When a subscription has cancel_at_period_end = true and current_period_end has passed,
-- the subscription should be treated as expired, not active.
-- This prevents stale "active" status when the Stripe webhook for
-- customer.subscription.deleted fails to arrive (common in test mode).

CREATE OR REPLACE FUNCTION public.get_effective_plan_for_org(p_org_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  org_sub RECORD;
  org_rec RECORD;
BEGIN
  IF p_org_id IS NULL THEN
    RETURN 'expired';
  END IF;

  SELECT s.plan, s.status, s.trial_ends_at, s.cancel_at_period_end, s.current_period_end
  INTO org_sub
  FROM public.subscriptions s
  WHERE s.organization_id = p_org_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF org_sub.status IN ('active', 'past_due') THEN
      -- Defensive check: if cancellation was scheduled and the billing period
      -- has ended, treat as expired regardless of the stale status value.
      -- This covers cases where the Stripe customer.subscription.deleted webhook
      -- was not received (e.g. test mode, network failure, webhook misconfiguration).
      IF org_sub.cancel_at_period_end = TRUE
         AND org_sub.current_period_end IS NOT NULL
         AND org_sub.current_period_end < NOW() THEN
        RETURN 'expired';
      END IF;
      RETURN org_sub.plan;
    END IF;
    IF org_sub.status = 'trialing' AND org_sub.trial_ends_at > NOW() THEN
      RETURN 'trial';
    END IF;
  END IF;

  SELECT o.subscription_status, o.trial_ends_at
  INTO org_rec
  FROM public.organizations o
  WHERE o.id = p_org_id;

  IF NOT FOUND THEN
    RETURN 'expired';
  END IF;

  IF org_rec.subscription_status = 'pending' THEN
    RETURN 'pending';
  END IF;

  IF org_rec.subscription_status = 'trialing' AND org_rec.trial_ends_at > NOW() THEN
    RETURN 'trial';
  END IF;

  RETURN 'expired';
END;
$function$;
