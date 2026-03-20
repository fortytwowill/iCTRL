-- Backfill active platform terms acceptance for legacy users who previously
-- cleared the browser-local gate before server-side acceptance was deployed.

WITH active_terms AS (
  SELECT id
  FROM public.legal_document_versions
  WHERE document_key = 'platform_terms'
    AND is_active = TRUE
  ORDER BY effective_at DESC, created_at DESC, id DESC
  LIMIT 1
)
INSERT INTO public.user_legal_acceptances (
  user_id,
  document_version_id,
  accepted_at,
  acceptance_source,
  email_snapshot,
  organization_id_snapshot,
  role_snapshot
)
SELECT
  p.id,
  active_terms.id,
  NOW(),
  'legacy_backfill',
  au.email,
  p.organization_id,
  p.role
FROM public.profiles p
JOIN auth.users au
  ON au.id = p.id
CROSS JOIN active_terms
LEFT JOIN public.user_legal_acceptances ula
  ON ula.user_id = p.id
 AND ula.document_version_id = active_terms.id
WHERE active_terms.id IS NOT NULL
  AND au.email_confirmed_at IS NOT NULL
  AND ula.id IS NULL;
