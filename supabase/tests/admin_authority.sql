-- Run after migrations with: npx supabase db query --linked --file supabase/tests/admin_authority.sql
-- Real PostgreSQL roles and signup triggers; every fixture and mutation is rolled back.
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
DO $$
DECLARE
  platform_owner uuid := gen_random_uuid();
  tenant_owner uuid := gen_random_uuid();
  platform_org uuid;
  tenant_org uuid;
  tenant_email text := 'authority-' || tenant_owner::text || '@example.invalid';
  invitation_email text := 'invite-' || platform_owner::text || '@example.invalid';
  trial_end timestamptz := now() + interval '30 days';
  saved_end timestamptz;
  document_id uuid;
  affected integer;
  audit_count integer;
  date_rejected boolean := false;
  items_before_delete bigint;
BEGIN
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (platform_owner, 'authority-' || platform_owner::text || '@example.invalid',
      jsonb_build_object('full_name', 'Platform owner regression', 'organization_name', 'Authority regression A')),
    (tenant_owner, tenant_email,
      jsonb_build_object('full_name', 'Tenant owner regression', 'organization_name', 'Authority regression B'));

  SELECT organization_id INTO STRICT platform_org FROM public.profiles WHERE id = platform_owner;
  SELECT organization_id INTO STRICT tenant_org FROM public.profiles WHERE id = tenant_owner;
  UPDATE public.profiles SET is_platform_admin = true WHERE id = platform_owner;
  INSERT INTO public.items (item_code, description, organization_id)
  VALUES ('authority-' || tenant_owner::text, 'Isolated inventory regression', tenant_org);

  SELECT id INTO STRICT document_id FROM public.legal_document_versions
  WHERE document_key = 'platform_terms' AND is_active;
  INSERT INTO public.user_legal_acceptances (user_id, document_version_id)
  VALUES (platform_owner, document_id);

  PERFORM set_config('request.jwt.claim.sub', platform_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', platform_owner, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  ASSERT public.get_user_role() = 'master_admin', 'Platform capability destroyed the organization role';
  ASSERT public.is_platform_admin(), 'Platform owner lost platform capability';
  ASSERT (SELECT role = 'master_admin' FROM public.profiles WHERE id = platform_owner), 'Own profile cannot be read';
  ASSERT NOT (SELECT needs_acceptance FROM public.get_required_terms_status()), 'Accepted user is sent to legal acceptance';
  ASSERT (SELECT bool_and(organization_id = platform_org) FROM public.profiles), 'Platform capability widened direct tenant profile access';
  PERFORM public.admin_list_organizations();
  PERFORM public.admin_list_accounts();
  PERFORM public.admin_get_statistics();
  PERFORM public.admin_list_platform_admins();

  BEGIN
    PERFORM count(*) FROM auth.users;
    RAISE EXCEPTION 'Authenticated caller can directly read auth.users';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM public.start_trial();
  UPDATE public.organizations SET name = 'Authority regression settings updated' WHERE id = platform_org;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'Master admin cannot update their organization';
  PERFORM public.get_organization_users();
  PERFORM public.invite_user(invitation_email, platform_org, 'user');

  BEGIN
    PERFORM public.admin_set_trial_end_date(tenant_org, NULL);
  EXCEPTION WHEN raise_exception THEN
    date_rejected := true;
  END;
  ASSERT date_rejected, 'A null trial date was accepted';

  PERFORM public.admin_set_trial_end_date(tenant_org, trial_end);
  EXECUTE 'RESET ROLE';
  ASSERT ((SELECT trial_ends_at FROM public.organizations WHERE id = tenant_org)
    = (SELECT trial_ends_at FROM public.subscriptions WHERE organization_id = tenant_org)),
    'Organization and subscription trial timestamps diverged';
  ASSERT (SELECT status = 'trialing' FROM public.subscriptions WHERE organization_id = tenant_org),
    'Subscription is not trialing after set_trial_end_date';

  saved_end := trial_end + interval '12 hours';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.admin_set_trial_end_date(tenant_org, saved_end);
  EXECUTE 'RESET ROLE';
  ASSERT ((SELECT trial_ends_at FROM public.organizations WHERE id = tenant_org) = saved_end
    AND (SELECT trial_ends_at FROM public.subscriptions WHERE organization_id = tenant_org) = saved_end),
    'Existing subscription was not updated by a second trial date save';

  PERFORM set_config('request.jwt.claim.sub', tenant_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tenant_owner, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  ASSERT public.get_trial_ends_at() = saved_end, 'Tenant-visible trial end does not match the saved admin date';
  ASSERT public.get_effective_plan() = 'trial', 'Tenant effective plan is not trial during the trial window';
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub', platform_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', platform_owner, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  PERFORM public.admin_promote_by_email(upper(tenant_email));
  EXECUTE 'RESET ROLE';
  ASSERT (SELECT is_platform_admin AND role = 'master_admin' AND organization_id = tenant_org
    FROM public.profiles WHERE id = tenant_owner), 'Promotion changed tenant role or membership';
  ASSERT (SELECT trial_ends_at = saved_end FROM public.subscriptions WHERE organization_id = tenant_org), 'Trial date did not persist';
  ASSERT EXISTS (SELECT 1 FROM public.organization_invitations
    WHERE email = invitation_email AND organization_id = platform_org AND role = 'user'), 'Organization invitation was not created';
  SELECT count(*) INTO audit_count FROM public.platform_admin_audit_log
  WHERE admin_id = platform_owner AND target_organization_id = tenant_org AND action = 'set_trial_end_date';
  ASSERT audit_count = 2, 'Trial mutations have no matching audit events';
  ASSERT EXISTS (SELECT 1 FROM public.platform_admin_audit_log
    WHERE admin_id = platform_owner AND target_user_id = tenant_owner AND action = 'promote_admin_by_email'), 'Promotion has no matching audit event';

  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.admin_delete_platform_admin(tenant_owner);
  PERFORM public.admin_promote_to_platform_admin(tenant_owner);
  PERFORM public.admin_delete_platform_admin(tenant_owner);
  EXECUTE 'RESET ROLE';
  ASSERT (SELECT NOT is_platform_admin AND role = 'master_admin' AND deleted_at IS NULL
    FROM public.profiles WHERE id = tenant_owner), 'Revocation deleted the tenant owner or changed their role';
  ASSERT (SELECT owner_user_id = tenant_owner FROM public.organizations WHERE id = tenant_org), 'Revocation changed ownership';

  PERFORM set_config('request.jwt.claim.sub', tenant_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tenant_owner, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  ASSERT NOT public.is_platform_admin(), 'Organization master admin has global authority';
  ASSERT (SELECT needs_acceptance FROM public.get_required_terms_status()), 'Another user''s acceptance satisfied this tenant';
  ASSERT (SELECT role = 'master_admin' FROM public.profiles WHERE id = tenant_owner), 'Ordinary owner profile read fails';
  ASSERT NOT EXISTS (SELECT 1 FROM public.organizations WHERE id = platform_org), 'Tenant owner can read another organization';
  UPDATE public.organizations SET name = 'Forbidden cross-organization update' WHERE id = platform_org;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'Tenant owner changed another organization';

  BEGIN
    UPDATE public.profiles SET is_platform_admin = true WHERE id = tenant_owner;
    RAISE EXCEPTION 'Tenant owner can promote themselves through profile UPDATE';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    PERFORM public.admin_list_organizations();
    RAISE EXCEPTION 'Tenant owner can call platform listing';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.admin_set_trial_end_date(platform_org, trial_end);
    RAISE EXCEPTION 'Tenant owner can set another organization trial';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.admin_delete_organization(platform_org);
    RAISE EXCEPTION 'Tenant owner can delete another organization';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.admin_promote_by_email(tenant_email);
    RAISE EXCEPTION 'Tenant owner can promote a platform admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', platform_owner::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', platform_owner, 'role', 'authenticated')::text, true);
  PERFORM public.admin_extend_trial(tenant_org, 7);
  EXECUTE 'RESET ROLE';
  ASSERT ((SELECT trial_ends_at FROM public.organizations WHERE id = tenant_org)
    = (SELECT trial_ends_at FROM public.subscriptions WHERE organization_id = tenant_org)
    AND (SELECT trial_ends_at FROM public.subscriptions WHERE organization_id = tenant_org)
      = saved_end + interval '7 days'),
    'Extend trial did not add exactly 7 days in sync across organization and subscription';
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.admin_free_account(tenant_org);
  items_before_delete := (public.admin_get_statistics()->>'total_items')::bigint;
  PERFORM public.admin_delete_organization(tenant_org);
  ASSERT (public.admin_get_statistics()->>'total_items')::bigint = items_before_delete - 1,
    'Inventory in a deleted organization is still counted';
  EXECUTE 'RESET ROLE';
  ASSERT (SELECT deleted_at IS NOT NULL FROM public.organizations WHERE id = tenant_org), 'Organization soft deletion failed';
  ASSERT EXISTS (SELECT 1 FROM public.platform_admin_audit_log
    WHERE admin_id = platform_owner AND target_organization_id = tenant_org AND action = 'delete_organization'), 'Organization deletion has no audit event';

  UPDATE public.profiles SET deleted_at = now() WHERE id = platform_owner;
  EXECUTE 'SET LOCAL ROLE authenticated';
  ASSERT NOT public.is_platform_admin(), 'Deleted profile retains global authority';
  BEGIN
    PERFORM public.admin_get_statistics();
    RAISE EXCEPTION 'Deleted admin can access platform statistics';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
END;
$$;
ROLLBACK;
SELECT 'PASS: dual authority, legal isolation, tenant permissions, admin mutations and audit, escalation and deleted-user denial' AS result;
