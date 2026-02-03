-- Add ABC curve enum type
CREATE TYPE abc_classification AS ENUM ('A', 'B', 'C');

-- Extend items table with new columns for enhanced IMS
ALTER TABLE public.items
ADD COLUMN external_item_code TEXT,
ADD COLUMN category TEXT DEFAULT 'General',
ADD COLUMN initial_quantity INTEGER DEFAULT 0,
ADD COLUMN restock_level INTEGER DEFAULT 0,
ADD COLUMN abc_curve abc_classification DEFAULT 'C',
ADD COLUMN optimal_inventory INTEGER DEFAULT 10,
ADD COLUMN unit_value DECIMAL(10, 2) DEFAULT 0.00;

-- Create settings table for ABC curve thresholds
CREATE TABLE public.settings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on settings
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Allow all operations on settings (no auth required for this internal app)
CREATE POLICY "Allow all operations on settings"
ON public.settings
FOR ALL
USING (true)
WITH CHECK (true);

-- Add trigger for updated_at on settings
CREATE TRIGGER update_settings_updated_at
BEFORE UPDATE ON public.settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Insert default ABC threshold settings
INSERT INTO public.settings (key, value)
VALUES ('abc_thresholds', '{"A": 30, "B": 20, "C": 10}')
ON CONFLICT (key) DO NOTHING;

-- Add an index for category lookups
CREATE INDEX idx_items_category ON public.items(category);
CREATE INDEX idx_items_abc_curve ON public.items(abc_curve);

-- Add transaction type index for filtering logs
CREATE INDEX idx_transaction_logs_type ON public.transaction_logs(transaction_type);
CREATE INDEX idx_transaction_logs_created_at ON public.transaction_logs(created_at DESC);