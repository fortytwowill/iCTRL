-- Create categories table
CREATE TABLE public.categories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

-- Create policy for categories
CREATE POLICY "Allow all operations on categories"
ON public.categories
FOR ALL
USING (true)
WITH CHECK (true);

-- Create trigger for automatic timestamp updates on categories
CREATE TRIGGER update_categories_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create a default "System" personnel for restock operations
INSERT INTO public.personnel (name, person_barcode)
SELECT 'System', 'SYSTEM'
WHERE NOT EXISTS (SELECT 1 FROM public.personnel WHERE person_barcode = 'SYSTEM');

-- Create a default "Restock" project for restock operations
INSERT INTO public.projects (project_name, project_barcode)
SELECT 'Restock', 'RESTOCK'
WHERE NOT EXISTS (SELECT 1 FROM public.projects WHERE project_barcode = 'RESTOCK');

-- Insert some default categories
INSERT INTO public.categories (name) VALUES
  ('General'),
  ('Electronics'),
  ('Tools'),
  ('Office Supplies'),
  ('Safety Equipment')
ON CONFLICT (name) DO NOTHING;