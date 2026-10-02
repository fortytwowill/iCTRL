-- Platform Admin Schema Migration
-- 1. Add 'platform_admin' to user_role enum
-- 2. Add deleted_at to profiles for soft delete
-- 3. Create platform_admin_audit_log table

-- 1. Extend user_role enum
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'platform_admin';

-- 2. Add soft delete column to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at) WHERE deleted_at IS NOT NULL;

-- 3. Create audit log table
CREATE TABLE IF NOT EXISTS public.platform_admin_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action text NOT NULL,
    target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    target_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_created_at
ON public.platform_admin_audit_log(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_target_user
ON public.platform_admin_audit_log(target_user_id)
WHERE target_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_target_org
ON public.platform_admin_audit_log(target_organization_id)
WHERE target_organization_id IS NOT NULL;

ALTER TABLE public.platform_admin_audit_log ENABLE ROW LEVEL SECURITY;