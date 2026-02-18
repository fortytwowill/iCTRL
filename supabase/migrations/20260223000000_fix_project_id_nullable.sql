-- Fix transaction_logs project_id to allow NULL for restock/added_item operations
-- This allows warehouse movements without requiring a project

ALTER TABLE public.transaction_logs 
ALTER COLUMN project_id DROP NOT NULL;

-- Create a default "System" personnel for restock operations if it doesn't exist  
INSERT INTO public.personnel (name, person_barcode)
SELECT 'System', 'SYSTEM'
WHERE NOT EXISTS (SELECT 1 FROM public.personnel WHERE person_barcode = 'SYSTEM');
