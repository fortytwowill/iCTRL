-- ═══════════════════════════════════════════════════════════════════════════
-- Migration: Fix Function Search Path Mutable
-- Date: 2026-03-02
-- Purpose:
--   Supabase Security Advisor warns when Postgres functions do not have a
--   locked search_path. Without SET search_path = public, a malicious actor
--   who can create schemas could shadow table names and redirect a function
--   to resolve objects from a different schema.
--
--   Fix: ALTER each function to SET search_path = public.
--   This is a non-breaking change — it only locks which schema the function
--   resolves unqualified names against (which is already public everywhere).
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Functions with no parameters ────────────────────────────────────────────
ALTER FUNCTION public.start_trial()
  SET search_path = public;

ALTER FUNCTION public.can_write()
  SET search_path = public;

ALTER FUNCTION public.get_organization_users()
  SET search_path = public;

ALTER FUNCTION public.handle_new_user()
  SET search_path = public;

ALTER FUNCTION public.get_user_role()
  SET search_path = public;

ALTER FUNCTION public.get_current_organization_id()
  SET search_path = public;

ALTER FUNCTION public.update_updated_at_column()
  SET search_path = public;

ALTER FUNCTION public.get_effective_plan()
  SET search_path = public;

ALTER FUNCTION public.get_subscription_status()
  SET search_path = public;

ALTER FUNCTION public.get_trial_ends_at()
  SET search_path = public;

ALTER FUNCTION public.get_org_subscription()
  SET search_path = public;

-- ─── Functions with parameters (must include argument types for uniqueness) ──
ALTER FUNCTION public.update_user_role(
  uuid,
  public.user_role
)
  SET search_path = public;

ALTER FUNCTION public.set_user_as_master_admin(
  uuid
)
  SET search_path = public;

ALTER FUNCTION public.checkout_item(
  text,    -- p_item_code
  integer, -- p_quantity
  uuid,    -- p_person_id
  uuid     -- p_project_id
)
  SET search_path = public;
