-- Add RLS policies for platform_admin to bypass org-scoped restrictions
-- SECURITY INVOKER RPCs run as the authenticated user, so they must pass RLS.
-- Existing policies restrict to own org; platform admins need cross-org access.

-- profiles: allow platform_admin to SELECT all profiles
CREATE POLICY "profiles_select_platform_admin" ON public.profiles
FOR SELECT TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- profiles: allow platform_admin to UPDATE any profile (for role changes)
CREATE POLICY "profiles_update_platform_admin" ON public.profiles
FOR UPDATE TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin')
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- organizations: allow platform_admin to SELECT all orgs
CREATE POLICY "org_select_platform_admin" ON public.organizations
FOR SELECT TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- organizations: allow platform_admin to UPDATE orgs (for soft delete)
CREATE POLICY "org_update_platform_admin" ON public.organizations
FOR UPDATE TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin')
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- subscriptions: allow platform_admin to SELECT all subscriptions
CREATE POLICY "subscriptions_select_platform_admin" ON public.subscriptions
FOR SELECT TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- subscriptions: allow platform_admin to INSERT (for trial creation)
CREATE POLICY "subscriptions_insert_platform_admin" ON public.subscriptions
FOR INSERT TO authenticated
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- subscriptions: allow platform_admin to UPDATE (for trial extension)
CREATE POLICY "subscriptions_update_platform_admin" ON public.subscriptions
FOR UPDATE TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin')
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- platform_admin_audit_log: allow platform_admin to INSERT
CREATE POLICY "audit_log_insert_platform_admin" ON public.platform_admin_audit_log
FOR INSERT TO authenticated
WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');

-- platform_admin_audit_log: already has SELECT policy via get_user_role(), but that may fail in INVOKER
-- Add explicit platform_admin select policy
CREATE POLICY "audit_log_select_platform_admin" ON public.platform_admin_audit_log
FOR SELECT TO authenticated
USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'platform_admin');