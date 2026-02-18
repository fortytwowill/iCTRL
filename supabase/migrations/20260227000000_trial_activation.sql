-- Migration: Explicit trial activation
-- 1. New users start as 'pending' (no trial until they click "Start Free Trial")
-- 2. start_trial() RPC: activates trial + promotes user to master_admin
-- 3. Split RLS policies: reads always allowed for org members, writes blocked when expired/pending

-- ─── 1. Update handle_new_user trigger to set 'pending' status ───────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  org_id UUID;
  org_name TEXT;
BEGIN
  org_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'organization_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    'My Organization'
  );

  -- 'pending' means trial has NOT been started yet
  INSERT INTO public.organizations (name, subscription_status, trial_ends_at)
  VALUES (org_name, 'pending', NULL)
  RETURNING id INTO org_id;

  INSERT INTO public.profiles (id, organization_id, role, full_name)
  VALUES (
    NEW.id,
    org_id,
    'user'::public.user_role,
    NEW.raw_user_meta_data->>'full_name'
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Re-attach the trigger (idempotent)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─── 2. Update get_effective_plan() to handle 'pending' ──────────────────────
CREATE OR REPLACE FUNCTION public.get_effective_plan()
RETURNS TEXT AS $$
DECLARE
  org_sub RECORD;
  org_rec RECORD;
BEGIN
  -- Check paid subscription first
  SELECT s.plan, s.status, s.trial_ends_at
  INTO org_sub
  FROM public.subscriptions s
  JOIN public.profiles p ON p.organization_id = s.organization_id
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF FOUND THEN
    IF org_sub.status IN ('active', 'past_due') THEN
      RETURN org_sub.plan;
    END IF;
    IF org_sub.status = 'trialing' AND org_sub.trial_ends_at > NOW() THEN
      RETURN 'trial';
    END IF;
    RETURN 'expired';
  END IF;

  -- Fall back to organization-level status
  SELECT subscription_status, trial_ends_at
  INTO org_rec
  FROM public.organizations
  WHERE id = (
    SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
  );

  IF NOT FOUND THEN
    RETURN 'pending';
  END IF;

  IF org_rec.subscription_status = 'pending' THEN
    RETURN 'pending';
  END IF;

  IF org_rec.subscription_status = 'trialing' THEN
    IF org_rec.trial_ends_at IS NOT NULL AND org_rec.trial_ends_at > NOW() THEN
      RETURN 'trial';
    ELSE
      RETURN 'expired';
    END IF;
  END IF;

  RETURN 'expired';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_effective_plan() TO authenticated;

-- ─── 3. New RPC: start_trial() ───────────────────────────────────────────────
-- Called when the user explicitly clicks "Start Free Trial" on the Subscribe page.
-- Sets org to trialing + promotes the calling user to master_admin.
CREATE OR REPLACE FUNCTION public.start_trial()
RETURNS JSONB AS $$
DECLARE
  calling_user_id UUID := auth.uid();
  org_id UUID;
  current_status TEXT;
BEGIN
  IF calling_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  -- Get org info
  SELECT p.organization_id, o.subscription_status
  INTO org_id, current_status
  FROM public.profiles p
  JOIN public.organizations o ON o.id = p.organization_id
  WHERE p.id = calling_user_id
  LIMIT 1;

  IF org_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No organization found');
  END IF;

  -- Only allow starting trial if status is 'pending'
  -- (prevents restarting trial after it expired)
  IF current_status != 'pending' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Trial can only be started once. Your current status is: ' || current_status
    );
  END IF;

  -- Activate trial on organization
  UPDATE public.organizations
  SET
    subscription_status = 'trialing',
    trial_ends_at       = NOW() + INTERVAL '14 days',
    updated_at          = NOW()
  WHERE id = org_id;

  -- Promote calling user to master_admin
  UPDATE public.profiles
  SET
    role       = 'master_admin'::public.user_role,
    updated_at = NOW()
  WHERE id = calling_user_id;

  RETURN jsonb_build_object('success', true, 'trial_ends_at', (NOW() + INTERVAL '14 days')::TEXT);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.start_trial() TO authenticated;

-- ─── 4. Split RLS policies: reads always work, writes blocked when expired/pending ──
-- We replace the unified "FOR ALL" policies with separate SELECT + write policies.
-- SELECT: any org member can always read (even expired — read-only access preserved)
-- INSERT/UPDATE/DELETE: blocked when plan is 'expired' or 'pending'

-- Helper: returns TRUE if the user's current plan allows writes
CREATE OR REPLACE FUNCTION public.can_write()
RETURNS BOOLEAN AS $$
  SELECT get_effective_plan() NOT IN ('expired', 'pending');
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION public.can_write() TO authenticated;

-- ── ITEMS ──────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped items" ON public.items;

CREATE POLICY "Org items read" ON public.items
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org items write" ON public.items
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org items update" ON public.items
  FOR UPDATE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  )
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org items delete" ON public.items
  FOR DELETE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

-- ── PERSONNEL ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped personnel" ON public.personnel;

CREATE POLICY "Org personnel read" ON public.personnel
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org personnel write" ON public.personnel
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org personnel update" ON public.personnel
  FOR UPDATE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  )
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org personnel delete" ON public.personnel
  FOR DELETE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

-- ── PROJECTS ───────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped projects" ON public.projects;

CREATE POLICY "Org projects read" ON public.projects
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org projects write" ON public.projects
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org projects update" ON public.projects
  FOR UPDATE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  )
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org projects delete" ON public.projects
  FOR DELETE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

-- ── TRANSACTION LOGS ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped transaction_logs" ON public.transaction_logs;

CREATE POLICY "Org logs read" ON public.transaction_logs
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org logs write" ON public.transaction_logs
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

-- Transaction logs are generally append-only; no UPDATE/DELETE policies needed

-- ── CATEGORIES ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped categories" ON public.categories;

CREATE POLICY "Org categories read" ON public.categories
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org categories write" ON public.categories
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org categories update" ON public.categories
  FOR UPDATE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  )
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org categories delete" ON public.categories
  FOR DELETE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

-- ── SETTINGS ───────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped settings" ON public.settings;

CREATE POLICY "Org settings read" ON public.settings
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  );

CREATE POLICY "Org settings write" ON public.settings
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );

CREATE POLICY "Org settings update" ON public.settings
  FOR UPDATE
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
  )
  WITH CHECK (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1)
    AND public.can_write()
  );
