CREATE TABLE IF NOT EXISTS public.analytics_event_dedupe (
  dedupe_key text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.analytics_event_dedupe ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.analytics_event_dedupe FROM anon;
REVOKE ALL ON TABLE public.analytics_event_dedupe FROM authenticated;

CREATE INDEX IF NOT EXISTS analytics_event_dedupe_created_at_idx
  ON public.analytics_event_dedupe (created_at DESC);
