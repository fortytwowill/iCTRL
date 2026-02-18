-- Migration: Fix self-referential (recursive) RLS on profiles table
-- The previous policy used "SELECT FROM profiles WHERE id = auth.uid()" inside
-- a policy ON profiles — causing an infinite loop. Postgres resolves it by
-- returning 0 rows, so the app can never read its own profile → isAdmin = false.
--
-- Fix:
--   1. "view own profile"  → USING (id = auth.uid())              [no subquery]
--   2. "view org profiles" → USING (organization_id = get_current_organization_id())
--      get_current_organization_id() is SECURITY DEFINER — it bypasses RLS, no recursion.

-- ─── Drop the recursive policy ───────────────────────────────────────────────
DROP POLICY IF EXISTS "Users can view org profiles" ON public.profiles;

-- Also drop any old "own profile" policy so we can recreate cleanly
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

-- ─── 1. Own-profile read: no subquery, no recursion ─────────────────────────
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT
  USING (id = auth.uid());

-- ─── 2. Org-member read: uses SECURITY DEFINER function (no recursion) ───────
-- get_current_organization_id() queries profiles with SECURITY DEFINER,
-- so it bypasses RLS and avoids the recursive loop.
CREATE POLICY "Users can view org profiles" ON public.profiles
  FOR SELECT
  USING (
    organization_id = public.get_current_organization_id()
  );

-- ─── 3. Own-profile write policies (safe — use auth.uid() directly) ──────────
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Note: INSERT on profiles is done by the handle_new_user SECURITY DEFINER trigger,
-- so no INSERT policy is needed for the authenticated role.
