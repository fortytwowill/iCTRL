-- Create storage bucket for bug report screenshot attachments
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bug-report-attachments',
  'bug-report-attachments',
  true,
  '10485760', -- 10 MB
  '{image/png,image/jpeg,image/webp,image/gif}'
)
ON CONFLICT (id) DO NOTHING;

-- RLS: only authenticated users can upload to this bucket
CREATE POLICY "Authenticated users can upload bug report attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'bug-report-attachments'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- RLS: users can read their own uploads
CREATE POLICY "Users can read their own bug report attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'bug-report-attachments'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- RLS: anyone can read public (already-uploaded) attachments by URL
CREATE POLICY "Public can read bug report attachments"
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'bug-report-attachments');

-- ── bug_reports table ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS bug_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  page_url TEXT,
  screenshot_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE bug_reports ENABLE ROW LEVEL SECURITY;

-- Any authenticated user can insert their own bug report
CREATE POLICY "Users can insert bug reports"
ON bug_reports FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

-- Users can view their own bug reports
CREATE POLICY "Users can view their own bug reports"
ON bug_reports FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- Master admins can see all bug reports in their org
CREATE POLICY "Master admins can view org bug reports"
ON bug_reports FOR SELECT TO authenticated
USING (
  organization_id IN (
    SELECT organization_id FROM profiles WHERE id = auth.uid() AND (role = 'master_admin' OR role = 'admin')
  )
);

-- Edge function (service role) bypasses RLS via SECURITY DEFINER pattern
