-- Migration: Add missing columns to existing tables
-- Run this to add all columns that might be missing

-- Items table - add missing columns
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS abc_curve TEXT;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS initial_quantity INTEGER;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS optimal_inventory INTEGER;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS restock_level INTEGER;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS unit_value NUMERIC;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS external_item_code TEXT;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Personnel table - add missing columns
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Projects table - add missing columns
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Transaction Logs table - add missing columns
ALTER TABLE public.transaction_logs ADD COLUMN IF NOT EXISTS entry_type TEXT;
ALTER TABLE public.transaction_logs ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Categories table - add missing columns
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Settings table - add missing columns
ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Organizations table (should be created if not exists)
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create user_role enum if not exists
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM ('admin', 'user', 'master_admin');
  ELSE
    ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'master_admin';
  END IF;
END $$;

-- Profiles table (should be created if not exists)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  role public.user_role NOT NULL DEFAULT 'user',
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, organization_id)
);

-- Enable RLS on new tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Create RLS policies if they don't exist
DROP POLICY IF EXISTS "Users can view their organization" ON organizations;
CREATE POLICY "Users can view their organization" ON organizations
  FOR SELECT USING (id IN (SELECT organization_id FROM profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (id = auth.uid());

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (id = auth.uid());

-- Grant permissions
GRANT ALL ON public.organizations TO authenticated;
GRANT ALL ON public.profiles TO authenticated;
