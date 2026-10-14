-- Phase 2: Serial/Batch Tracking + Purchase Orders
-- 1. Serial Numbers table
CREATE TABLE IF NOT EXISTS public.serial_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE,
  serial_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available', -- available, sold, returned, defective
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(item_code, serial_number)
);

-- 2. Batch Lots table
CREATE TABLE IF NOT EXISTS public.batch_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE,
  lot_number TEXT NOT NULL,
  expiry_date DATE,
  quantity INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(item_code, lot_number)
);

-- 3. Purchase Orders table
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  po_number TEXT NOT NULL UNIQUE,
  vendor_id UUID REFERENCES public.vendors(id),
  status TEXT NOT NULL DEFAULT 'draft', -- draft, sent, received, closed
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery DATE,
  total_amount NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. PO Line Items table
CREATE TABLE IF NOT EXISTS public.po_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_code TEXT REFERENCES public.items(item_code) ON DELETE CASCADE,
  quantity INTEGER NOT NULL,
  unit_price NUMERIC NOT NULL,
  received_quantity INTEGER DEFAULT 0
);

-- 5. Enable RLS
ALTER TABLE public.serial_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.po_line_items ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies (org-scoped)
CREATE POLICY "Org users can view serials" ON public.serial_numbers FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Org users can view batches" ON public.batch_lots FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Org users can view POs" ON public.purchase_orders FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "Org users can view PO lines" ON public.po_line_items FOR SELECT USING (organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid()));

-- Admin write policies
CREATE POLICY "Admins can manage serials" ON public.serial_numbers FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = serial_numbers.organization_id AND role IN ('admin', 'master_admin')));
CREATE POLICY "Admins can manage batches" ON public.batch_lots FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = batch_lots.organization_id AND role IN ('admin', 'master_admin')));
CREATE POLICY "Admins can manage POs" ON public.purchase_orders FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = purchase_orders.organization_id AND role IN ('admin', 'master_admin')));
CREATE POLICY "Admins can manage PO lines" ON public.po_line_items FOR ALL USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND organization_id = po_line_items.organization_id AND role IN ('admin', 'master_admin')));