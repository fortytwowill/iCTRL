-- Create entry_type enum for transaction logs
CREATE TYPE public.entry_type AS ENUM ('added_item', 'restock', 'checkout');

-- Add entry_type column to transaction_logs
ALTER TABLE public.transaction_logs 
ADD COLUMN entry_type public.entry_type;

-- Update existing restock entries based on transaction_type
UPDATE public.transaction_logs 
SET entry_type = 'restock'::public.entry_type 
WHERE transaction_type = 'restock';

-- Update existing checkout entries
UPDATE public.transaction_logs 
SET entry_type = 'checkout'::public.entry_type 
WHERE transaction_type = 'checkout';

-- Make project_id nullable for warehouse movements (restocks/added items don't need a project)
ALTER TABLE public.transaction_logs 
ALTER COLUMN project_id DROP NOT NULL;

-- Delete the "RESTOCK" project if it exists (we're moving to entry_type instead)
DELETE FROM public.projects WHERE project_barcode = 'RESTOCK';