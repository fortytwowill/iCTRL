-- Migration: Add authentication, roles, and organizations support
-- Run this migration to enable multi-tenant authentication with role-based access

-- 1. Create organizations table for multi-tenancy
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Create user_roles enum
CREATE TYPE public.user_role AS ENUM ('admin', 'user');

-- 3. Create profiles table (links to auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role public.user_role NOT NULL DEFAULT 'user',
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, organization_id)
);

-- 4. Create updated_at trigger function for organizations
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Add triggers for auto-updating timestamps
CREATE TRIGGER update_organizations_updated_at
  BEFORE UPDATE ON organizations
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- 6. Add organization_id to existing tables (for multi-tenancy)
-- First, add the column as nullable
ALTER TABLE public.items ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
ALTER TABLE public.categories ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
ALTER TABLE public.personnel ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
ALTER TABLE public.projects ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
ALTER TABLE public.transaction_logs ADD COLUMN organization_id UUID REFERENCES public.organizations(id);
ALTER TABLE public.settings ADD COLUMN organization_id UUID REFERENCES public.organizations(id);

-- 7. Enable Row Level Security on all tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personnel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- 8. Create RLS policies

-- Organizations: Users can only see their own organization
CREATE POLICY "Users can view their organization" ON organizations
  FOR SELECT USING (id IN (SELECT organization_id FROM profiles WHERE id = auth.uid()));

-- Profiles: Users can only view/update their own profile
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (id = auth.uid());

CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (id = auth.uid());

-- Items: Users can only access items in their organization
CREATE POLICY "Users can view items in their organization" ON items
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL  -- Keep existing null data accessible
  );

CREATE POLICY "Admins can insert items" ON items
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can update items" ON items
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can delete items" ON items
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

-- Categories: Same pattern as items
CREATE POLICY "Users can view categories in their organization" ON categories
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can insert categories" ON categories
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can update categories" ON categories
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can delete categories" ON categories
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

-- Personnel: Same pattern
CREATE POLICY "Users can view personnel in their organization" ON personnel
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can insert personnel" ON personnel
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can update personnel" ON personnel
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can delete personnel" ON personnel
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

-- Projects: Same pattern
CREATE POLICY "Users can view projects in their organization" ON projects
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can insert projects" ON projects
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can update projects" ON projects
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can delete projects" ON projects
  FOR DELETE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

-- Transaction Logs: Same pattern
CREATE POLICY "Users can view transaction logs in their organization" ON transaction_logs
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

CREATE POLICY "Users can insert transaction logs in their organization" ON transaction_logs
  FOR INSERT WITH CHECK (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

-- Settings: Same pattern
CREATE POLICY "Users can view settings in their organization" ON settings
  FOR SELECT USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid())
    OR organization_id IS NULL
  );

CREATE POLICY "Admins can update settings" ON settings
  FOR UPDATE USING (
    organization_id IN (SELECT organization_id FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR organization_id IS NULL
  );

-- 9. Create function to auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Create a default organization for the user
  INSERT INTO public.organizations (name)
  VALUES (COALESCE(NEW.raw_user_meta_data->>'full_name', 'My Organization'))
  RETURNING id INTO NEW.organization_id;
  
  -- Insert profile with the new organization
  INSERT INTO public.profiles (id, organization_id, role, full_name)
  VALUES (
    NEW.id,
    NEW.organization_id,
    COALESCE(NEW.raw_user_meta_data->>'role', 'user')::public.user_role,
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
