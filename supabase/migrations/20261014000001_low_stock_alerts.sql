-- Phase 1: Low Stock Alerts Schema
-- Adds reorder_point to items and creates inventory_alerts table with RLS

-- 1. Add reorder_point column to items table
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS reorder_point INTEGER;

-- 2. Create inventory_alerts table
CREATE TABLE IF NOT EXISTS public.inventory_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE,
  alert_type TEXT NOT NULL DEFAULT 'low_stock',
  message TEXT NOT NULL,
  is_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dismissed_at TIMESTAMPTZ
);
-- Partial unique index: only one active alert per item+type
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_alert ON public.inventory_alerts (item_code, alert_type) WHERE is_dismissed = FALSE;

-- 3. Enable RLS on inventory_alerts
ALTER TABLE public.inventory_alerts ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies for inventory_alerts
-- Users can only see alerts for their organization
CREATE POLICY "Users can view their org's alerts"
  ON public.inventory_alerts
  FOR SELECT
  USING (
    organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid())
  );

-- Only admins/master_admins can dismiss alerts
CREATE POLICY "Admins can dismiss alerts"
  ON public.inventory_alerts
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND organization_id = inventory_alerts.organization_id
      AND role IN ('admin', 'master_admin')
    )
  );

-- 5. Function to auto-create low stock alerts
CREATE OR REPLACE FUNCTION public.check_low_stock_alert()
RETURNS TRIGGER AS $$
BEGIN
  -- Only check if reorder_point is set and quantity dropped below it
  IF NEW.reorder_point IS NOT NULL AND NEW.amount <= NEW.reorder_point THEN
    -- Insert or update alert (avoid duplicates for same item)
    INSERT INTO public.inventory_alerts (organization_id, item_code, alert_type, message)
    VALUES (
      NEW.organization_id,
      NEW.item_code,
      'low_stock',
      'Item ' || NEW.item_code || ' is low on stock (' || NEW.amount || ' <= ' || NEW.reorder_point || ')'
    )
    ON CONFLICT (item_code, alert_type) WHERE is_dismissed = FALSE DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Trigger on items table
DROP TRIGGER IF EXISTS trg_check_low_stock ON public.items;
CREATE TRIGGER trg_check_low_stock
  AFTER INSERT OR UPDATE OF amount, reorder_point
  ON public.items
  FOR EACH ROW
  EXECUTE FUNCTION public.check_low_stock_alert();