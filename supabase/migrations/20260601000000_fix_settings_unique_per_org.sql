-- Ensure settings are unique per organization (not globally by key)

-- 1) Backfill NULL organization_id to the oldest organization (best-effort default)
DO $$
BEGIN
  UPDATE public.settings
  SET organization_id = (
    SELECT id FROM public.organizations ORDER BY created_at ASC LIMIT 1
  )
  WHERE organization_id IS NULL;
END;
$$;

-- 2) Deduplicate settings rows per (organization_id, key), keeping the latest
WITH ranked AS (
  SELECT
    id,
    organization_id,
    key,
    ROW_NUMBER() OVER (
      PARTITION BY organization_id, key
      ORDER BY updated_at DESC, created_at DESC
    ) AS rn
  FROM public.settings
)
DELETE FROM public.settings s
USING ranked r
WHERE s.id = r.id
  AND r.rn > 1;

-- 3) Drop the global unique constraint on key
ALTER TABLE public.settings
  DROP CONSTRAINT IF EXISTS settings_key_key;

-- 4) Enforce uniqueness per organization
CREATE UNIQUE INDEX IF NOT EXISTS settings_org_key_unique
  ON public.settings (organization_id, key);
