-- Fix willgomes master_admin role for CapyCo + fix get_required_terms_status + legal acceptances RLS

-- ============================================================
-- 1. Transfer CapyCo ownership to willgomes (f7b58bef-...)
-- Triggers organizations_enforce_owner and profiles_enforce_single_master_admin
-- block direct UPDATE, so we disable them temporarily.
-- ============================================================

ALTER TABLE public.organizations DISABLE TRIGGER organizations_enforce_owner;
ALTER TABLE public.profiles DISABLE TRIGGER profiles_enforce_single_master_admin;

-- Set willgomes as owner of CapyCo
UPDATE public.organizations
SET owner_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'
WHERE id = 'c898cc69-a3d9-4776-bbaf-ed224c5ff7ad';

-- Promote willgomes to master_admin for CapyCo
UPDATE public.profiles
SET role = 'master_admin', updated_at = now()
WHERE id = 'f7b58bef-704e-4f82-9344-85efde3a611f'
AND organization_id = 'c898cc69-a3d9-4776-bbaf-ed224c5ff7ad';

-- Re-enable triggers
ALTER TABLE public.organizations ENABLE TRIGGER organizations_enforce_owner;
ALTER TABLE public.profiles ENABLE TRIGGER profiles_enforce_single_master_admin;

-- ============================================================
-- 2. Fix get_required_terms_status: use SECURITY INVOKER + correct RETURNS TABLE
-- Original signature from 20260706000000_terms_acceptance.sql
-- ============================================================

DROP FUNCTION IF EXISTS public.get_required_terms_status();

CREATE OR REPLACE FUNCTION public.get_required_terms_status()
RETURNS TABLE(
  document_id UUID,
  document_key TEXT,
  version TEXT,
  title TEXT,
  body_markdown TEXT,
  summary_bullets JSONB,
  effective_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  needs_acceptance BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  RETURN QUERY
  WITH active_document AS (
    SELECT
      ldv.id,
      ldv.document_key,
      ldv.version,
      ldv.title,
      ldv.body_markdown,
      ldv.summary_bullets,
      ldv.effective_at
    FROM public.legal_document_versions ldv
    WHERE ldv.document_key = 'platform_terms'
      AND ldv.is_active = TRUE
    ORDER BY ldv.effective_at DESC, ldv.created_at DESC, ldv.id DESC
    LIMIT 1
  ),
  existing_acceptance AS (
    SELECT ula.document_version_id, MAX(ula.accepted_at) AS accepted_at
    FROM public.user_legal_acceptances ula
    WHERE ula.user_id = v_user_id
    GROUP BY ula.document_version_id
  )
  SELECT
    active_document.id,
    active_document.document_key,
    active_document.version,
    active_document.title,
    active_document.body_markdown,
    active_document.summary_bullets,
    active_document.effective_at,
    existing_acceptance.accepted_at,
    active_document.id IS NULL OR existing_acceptance.accepted_at IS NULL AS needs_acceptance
  FROM active_document
  LEFT JOIN existing_acceptance
    ON existing_acceptance.document_version_id = active_document.id;

  IF NOT FOUND THEN
    RETURN QUERY
    SELECT
      NULL::UUID,
      'platform_terms'::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      '[]'::JSONB,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      TRUE;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_required_terms_status() TO authenticated;

-- ============================================================
-- 3. Add RLS policies on user_legal_acceptances for platform_admin
-- SECURITY INVOKER context requires explicit RLS access.
-- ============================================================

-- Allow platform_admin to SELECT all legal acceptances (for admin panel)
CREATE POLICY "legal_acceptances_select_platform_admin" ON public.user_legal_acceptances
FOR SELECT TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- Allow users to SELECT their own acceptances
CREATE POLICY "legal_acceptances_select_own" ON public.user_legal_acceptances
FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- Allow users to INSERT their own acceptances
CREATE POLICY "legal_acceptances_insert_own" ON public.user_legal_acceptances
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

-- Allow platform_admin to INSERT acceptances (for admin-assisted acceptance)
CREATE POLICY "legal_acceptances_insert_platform_admin" ON public.user_legal_acceptances
FOR INSERT TO authenticated
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- Grant table-level permissions
GRANT SELECT ON public.user_legal_acceptances TO authenticated;
GRANT INSERT ON public.user_legal_acceptances TO authenticated;
GRANT SELECT ON public.legal_document_versions TO authenticated;