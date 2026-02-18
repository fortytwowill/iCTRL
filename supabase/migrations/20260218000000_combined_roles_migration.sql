-- Combined Migration: Add authentication, roles, organizations, and master-admin support
-- This migration is designed to be idempotent - it will not fail if tables already exist

-- 1. Create organizations table (ignore if exists)
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Create user_role enum (ignore if already exists - for PostgreSQL 9.3+)
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'user', 'master_admin');
  ELSE
    -- Add master_admin if enum exists but doesn't have it
    ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'master_admin';
  END IF;
END $$;

-- 3. Create profiles table (ignore if exists)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role public.user_role NOT NULL DEFAULT 'user',
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, organization_id)
);

-- 4. Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Add triggers for auto-updating timestamps (ignore if exists)
DROP TRIGGER IF EXISTS update_organizations_updated_at ON organizations;
CREATE TRIGGER update_organizations_updated_at
  BEFORE UPDATE ON organizations
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_profiles_updated_at ON profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- 6. Add organization_id to existing tables (ignore if column or table exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'items') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'items' AND column_name = 'organization_id') THEN
    ALTER TABLE public.items ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'categories') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'categories' AND column_name = 'organization_id') THEN
    ALTER TABLE public.categories ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'personnel') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'personnel' AND column_name = 'organization_id') THEN
    ALTER TABLE public.personnel ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'projects' AND column_name = 'organization_id') THEN
    ALTER TABLE public.projects ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'transaction_logs') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transaction_logs' AND column_name = 'organization_id') THEN
    ALTER TABLE public.transaction_logs ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'settings') AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'organization_id') THEN
    ALTER TABLE public.settings ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
  END IF;
END $$;

-- 7. Enable Row Level Security on tables that exist
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'organizations') THEN
    ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profiles') THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'items') THEN
    ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'categories') THEN
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'personnel') THEN
    ALTER TABLE public.personnel ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'transaction_logs') THEN
    ALTER TABLE public.transaction_logs ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'settings') THEN
    ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

-- 8. Create RLS policies (only for tables that exist)

-- Organizations policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'organizations') THEN
    DROP POLICY IF EXISTS "Users can view their organization" ON organizations;
    CREATE POLICY "Users can view their organization" ON organizations
      FOR SELECT USING (id IN (SELECT organization_id FROM profiles WHERE id = auth.uid()));
  END IF;
END $$;

-- Profiles policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'profiles') THEN
    DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
    CREATE POLICY "Users can view own profile" ON profiles
      FOR SELECT USING (id = auth.uid());

    DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
    CREATE POLICY "Users can update own profile" ON profiles
      FOR UPDATE USING (id = auth.uid());
  END IF;
END $$;

-- Items policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'items') THEN
    DROP POLICY IF EXISTS "Users can view items in their organization" ON items;
    CREATE POLICY "Users can view items in their organization" ON items
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
        OR organization_id IS NULL
      );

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
  END IF;
END $$;

-- Categories policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'categories') THEN
    DROP POLICY IF EXISTS "Users can view categories in their organization" ON categories;
    CREATE POLICY "Users can view categories in their organization" ON categories
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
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
  END IF;
END $$;

-- Personnel policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'personnel') THEN
    DROP POLICY IF EXISTS "Users can view personnel in their organization" ON personnel;
    CREATE POLICY "Users can view personnel in their organization" ON personnel
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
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
  END IF;
END $$;

-- Projects policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    DROP POLICY IF EXISTS "Users can view projects in their organization" ON projects;
    CREATE POLICY "Users can view projects in their organization" ON projects
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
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
  END IF;
END $$;

-- Transaction Logs policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'transaction_logs') THEN
    DROP POLICY IF EXISTS "Users can view transaction logs in their organization" ON transaction_logs;
    CREATE POLICY "Users can view transaction logs in their organization" ON transaction_logs
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
        OR organization_id IS NULL
      );

    DROP POLICY IF EXISTS "Users can insert transaction logs in their organization" ON transaction_logs;
    CREATE POLICY "Users can insert transaction logs in their organization" ON transaction_logs
      FOR INSERT WITH CHECK (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
        OR organization_id IS NULL
      );
  END IF;
END $$;

-- Settings policies
DO $$ 
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'settings') THEN
    DROP POLICY IF EXISTS "Users can view settings in their organization" ON settings;
    CREATE POLICY "Users can view settings in their organization" ON settings
      FOR SELECT USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
        OR organization_id IS NULL
      );

    DROP POLICY IF EXISTS "Admins can update settings" ON settings;
    CREATE POLICY "Admins can update settings" ON settings
      FOR UPDATE USING (
        organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'master_admin'))
        OR organization_id IS NULL
      );
  END IF;
END $$;

-- 9. Create function to auto-create profile on signup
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

-- 10. Create trigger for new user signup
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 11. Add function to get current user role
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS public.user_role AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid()
  LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;

-- 12. Add function to get current organization
CREATE OR REPLACE FUNCTION public.get_current_organization_id()
RETURNS UUID AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid()
  LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;

-- 13. Create function to update user role (restricted to master_admin)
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

  -- Only master_admin can change roles
  IF current_user_role != 'master_admin' THEN
    RAISE EXCEPTION 'Only master_admin can change user roles';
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

  -- Prevent master_admin from demoting themselves
  IF target_user_id = current_user_id AND new_role != 'master_admin' THEN
    RAISE EXCEPTION 'Cannot demote yourself from master_admin';
  END IF;

  -- Update the user's role
  UPDATE public.profiles
  SET role = new_role, updated_at = NOW()
  WHERE id = target_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 14. Create function to get all users in current organization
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

-- 15. Create function to set a user as master_admin (for manual use)
CREATE OR REPLACE FUNCTION public.set_user_as_master_admin(target_user_id UUID)
RETURNS void AS $$
DECLARE
  current_user_id UUID := auth.uid();
  current_user_role public.user_role;
BEGIN
  -- Get current user's role
  SELECT role INTO current_user_role 
  FROM public.profiles 
  WHERE id = current_user_id;

  -- Only master_admin can promote others
  IF current_user_role != 'master_admin' THEN
    RAISE EXCEPTION 'Only master_admin can promote users to master_admin';
  END IF;

  -- Update the user's role
  UPDATE public.profiles
  SET role = 'master_admin', updated_at = NOW()
  WHERE id = target_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 16. Grant execute permissions on functions to authenticated users
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_current_organization_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_user_role(UUID, public.user_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_as_master_admin(UUID) TO authenticated;
