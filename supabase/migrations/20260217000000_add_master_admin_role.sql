-- Migration: Add master-admin role for organization owners
-- This role is for the person who subscribed/owns the organization
-- Only master-admin can change user roles

-- 1. Update the user_role enum to include master-admin
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'master_admin';

-- 2. Create function to update user role (restricted to master-admin)
CREATE OR REPLACE FUNCTION public.update_user_role(
  target_user_id UUID,
  new_role public.user_role
)
RETURNS void AS $$
DECLARE
  current_user_id UUID := auth.uid();
  current_user_role public.user_role;
  target_organization_id UUID;
  current_organization_id UUID;
BEGIN
  -- Get current user's role
  SELECT role INTO current_user_role 
  FROM public.profiles 
  WHERE id = current_user_id;

  -- Only master-admin can change roles
  IF current_user_role != 'master_admin' THEN
    RAISE EXCEPTION 'Only master-admin can change user roles';
  END IF;

  -- Get target user's organization
  SELECT organization_id INTO target_organization_id
  FROM public.profiles
  WHERE id = target_user_id;

  -- Get current user's organization
  SELECT organization_id INTO current_organization_id
  FROM public.profiles
  WHERE id = current_user_id;

  -- Ensure both users are in the same organization
  IF target_organization_id != current_organization_id THEN
    RAISE EXCEPTION 'Cannot change role of user in different organization';
  END IF;

  -- Prevent master-admin from demoting themselves
  IF target_user_id = current_user_id AND new_role != 'master_admin' THEN
    RAISE EXCEPTION 'Cannot demote yourself from master-admin';
  END IF;

  -- Update the user's role
  UPDATE public.profiles
  SET role = new_role, updated_at = NOW()
  WHERE id = target_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Create function to get all users in current organization
CREATE OR REPLACE FUNCTION public.get_organization_users()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  role public.user_role,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
) AS $$
DECLARE
  current_user_id UUID := auth.uid();
  current_organization_id UUID;
BEGIN
  -- Get current user's organization
  SELECT organization_id INTO current_organization_id
  FROM public.profiles
  WHERE id = current_user_id;

  IF current_organization_id IS NULL THEN
    RAISE EXCEPTION 'User not associated with any organization';
  END IF;

  RETURN QUERY
  SELECT 
    p.id,
    p.full_name,
    u.email,
    p.role,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  JOIN auth.users u ON p.id = u.id
  WHERE p.organization_id = current_organization_id
  ORDER BY p.created_at ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Create function to set the first user as master-admin
-- This should be called after the first user signs up
CREATE OR REPLACE FUNCTION public.set_first_user_as_master_admin()
RETURNS void AS $$
DECLARE
  first_user_id UUID;
  first_organization_id UUID;
BEGIN
  -- Get the first user and their organization
  SELECT p.id, p.organization_id INTO first_user_id, first_organization_id
  FROM public.profiles p
  WHERE p.organization_id IS NOT NULL
  ORDER BY p.created_at ASC
  LIMIT 1;

  -- If this is the only user in the organization, make them master-admin
  IF first_user_id IS NOT NULL THEN
    UPDATE public.profiles
    SET role = 'master_admin'
    WHERE id = first_user_id AND role = 'user';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Update RLS policies to include master_admin permissions
-- Master-admin can do everything admins can do, plus change roles
DROP POLICY IF EXISTS "Admins can insert items" ON items;
CREATE POLICY "Admins can insert items" ON items
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can update items" ON items;
CREATE POLICY "Admins can update items" ON items
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can delete items" ON items;
CREATE POLICY "Admins can delete items" ON items
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can insert categories" ON categories;
CREATE POLICY "Admins can insert categories" ON categories
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can update categories" ON categories;
CREATE POLICY "Admins can update categories" ON categories
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can delete categories" ON categories;
CREATE POLICY "Admins can delete categories" ON categories
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can insert personnel" ON personnel;
CREATE POLICY "Admins can insert personnel" ON personnel
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can update personnel" ON personnel;
CREATE POLICY "Admins can update personnel" ON personnel
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can delete personnel" ON personnel;
CREATE POLICY "Admins can delete personnel" ON personnel
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can insert projects" ON projects;
CREATE POLICY "Admins can insert projects" ON projects
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can update projects" ON projects;
CREATE POLICY "Admins can update projects" ON projects
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can delete projects" ON projects;
CREATE POLICY "Admins can delete projects" ON projects
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

DROP POLICY IF EXISTS "Admins can update settings" ON settings;
CREATE POLICY "Admins can update settings" ON settings
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
    OR organization_id IS NULL
  );

-- 6. Update the handle_new_user function - all new users get "user" role by default
-- master_admin will be assigned manually or via subscription system later
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  org_id UUID;
BEGIN
  -- Create a default organization for the user
  INSERT INTO public.organizations (name)
  VALUES (COALESCE(NEW.raw_user_meta_data->>'full_name', 'My Organization'))
  RETURNING id INTO org_id;
  
  -- Insert profile with the new organization
  -- All new users get "user" role by default
  -- master_admin will be assigned manually later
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
