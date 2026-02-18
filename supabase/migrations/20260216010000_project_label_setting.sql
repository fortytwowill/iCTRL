-- Migration: Add project_label setting
-- This allows organizations to customize the "Projects" label to "Departments"

-- Insert default project_label setting
INSERT INTO public.settings (key, value)
VALUES ('project_label', '"Projects"')
ON CONFLICT (key) DO NOTHING;
