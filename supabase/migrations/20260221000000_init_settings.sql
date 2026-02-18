-- Initialize default settings
-- Run this to create default settings values

-- Insert ABC thresholds if not exists
INSERT INTO public.settings (key, value) 
VALUES ('abc_thresholds', '{"A": 30, "B": 20, "C": 10}')
ON CONFLICT (key) DO NOTHING;

-- Insert project label if not exists
INSERT INTO public.settings (key, value) 
VALUES ('project_label', '"Projects"')
ON CONFLICT (key) DO NOTHING;
