-- Every change to a ledger row, including cascades from an item rename or a deleted
-- project or account, leaves its old version in transaction_log_history. The function
-- runs as the owner: the app roles may only read that table (server/db/rls.ts).
CREATE FUNCTION public.record_transaction_log_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- Deleting an organisation takes its history with it.
  IF EXISTS (SELECT 1 FROM public.organization o WHERE o.id = OLD.organization_id) THEN
    INSERT INTO public.transaction_log_history
      (organization_id, log_id, operation, changed_by, old_row, new_row)
    VALUES (OLD.organization_id, OLD.id, lower(TG_OP),
      nullif(current_setting('app.user_id', true), ''), to_jsonb(OLD),
      CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(NEW) END);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER transaction_logs_history_update AFTER UPDATE ON public.transaction_logs
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION public.record_transaction_log_change();
--> statement-breakpoint
CREATE TRIGGER transaction_logs_history_delete AFTER DELETE ON public.transaction_logs
FOR EACH ROW EXECUTE FUNCTION public.record_transaction_log_change();
