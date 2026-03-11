import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function usePlanStatus() {
  const [plan, setPlan] = useState<string | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isActive = true;
    setIsLoading(true);

    Promise.all([
      supabase.rpc("get_effective_plan"),
      supabase.rpc("get_trial_ends_at"),
    ]).then(([planRes, trialRes]) => {
      if (!isActive) return;
      if (planRes.data) setPlan(planRes.data as string);
      if (trialRes.data) setTrialEndsAt(new Date(trialRes.data as string));
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, []);

  const daysLeft = trialEndsAt
    ? Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000))
    : null;

  return { plan, daysLeft, isLoading };
}
