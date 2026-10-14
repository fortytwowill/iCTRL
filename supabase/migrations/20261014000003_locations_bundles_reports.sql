-- Phase 3: Multi-Warehouse, Item Bundling, and Scheduled Reports
-- 1. Locations table
CREATE TABLE IF NOT EXISTS public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Add location_id to items
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.locations(id);
-- 2. Item Bundles table
CREATE TABLE IF NOT EXISTS public.item_bundles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  bundle_item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE, -- The "parent" item that represents the bundle
  component_item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE, -- The "child" item in the bundle
  quantity_required INTEGER NOT NULL DEFAULT 1, -- How many of the component are needed for one bundle
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(bundle_item_code, component_item_code)
);
-- 3. Scheduled Reports table
CREATE TABLE IF NOT EXISTS public.scheduled_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  report_type TEXT NOT NULL, -- 'inventory_summary', 'low_stock', 'transaction_log'
  frequency TEXT NOT NULL, -- 'daily', 'weekly', 'monthly'
  email_recipients TEXT[], -- Array of email addresses
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- 4. Enable RLS
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_bundles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_reports ENABLE ROW LEVEL SECURITY;
-- 5. RLS Policies
CREATE POLICY "Org users can view locations" ON public.locations FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Org users can view bundles" ON public.item_bundles FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Org users can view scheduled reports" ON public.scheduled_reports FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
-- Admin write policies
CREATE POLICY "Admins can manage locations" ON public.locations FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = locations.organization_id AND role IN ('admin', 'master_admin')));
CREATE POLICY "Admins can manage bundles" ON public.item_bundles FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = item_bundles.organization_id AND role IN ('admin', 'master_admin')));
CREATE POLICY "Users can manage their own scheduled reports" ON public.scheduled_reports FOR ALL USING (user_id = auth.uid());