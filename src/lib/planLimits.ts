import { supabase } from "@/integrations/supabase/client";

export type EffectivePlan = "pending" | "trial" | "expired" | "starter" | "business" | "enterprise";

export interface PlanLimitsSnapshot {
  plan: EffectivePlan;
  maxUsers: number | null;
  maxItems: number | null;
  currentUsers: number;
  pendingInvitations: number;
  currentItems: number;
}

export async function getPlanLimitsSnapshot(): Promise<PlanLimitsSnapshot> {
  const { data: planData, error: planError } = await supabase.rpc("get_effective_plan");
  if (planError) throw planError;

  const plan = (planData as EffectivePlan) ?? "expired";

  const { data: orgIdData, error: orgIdError } = await supabase.rpc("get_current_organization_id");
  if (orgIdError) throw orgIdError;
  if (!orgIdData) throw new Error("No organization found");
  const organizationId = orgIdData as string;

  const { count: usersCount, error: usersError } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId);
  if (usersError) throw usersError;

  const { count: pendingInvitesCount, error: invitesError } = await supabase
    .from("organization_invitations")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("status", "pending");
  if (invitesError) throw invitesError;

  const { count: itemsCount, error: itemsError } = await supabase
    .from("items")
    .select("item_code", { count: "exact", head: true })
    .eq("organization_id", organizationId);
  if (itemsError) throw itemsError;

  let maxUsers: number | null = null;
  let maxItems: number | null = null;

  if (plan !== "pending" && plan !== "expired") {
    const { data: limitsRow, error: limitsError } = await supabase
      .from("plan_limits")
      .select("max_users, max_items")
      .eq("plan", plan)
      .maybeSingle();
    if (limitsError) throw limitsError;
    maxUsers = limitsRow?.max_users ?? null;
    maxItems = limitsRow?.max_items ?? null;
  }

  return {
    plan,
    maxUsers,
    maxItems,
    currentUsers: usersCount ?? 0,
    pendingInvitations: pendingInvitesCount ?? 0,
    currentItems: itemsCount ?? 0,
  };
}

export function isUserLimitReached(snapshot: PlanLimitsSnapshot): boolean {
  return snapshot.maxUsers !== null && (snapshot.currentUsers + snapshot.pendingInvitations) >= snapshot.maxUsers;
}

export function isItemLimitReached(snapshot: PlanLimitsSnapshot): boolean {
  return snapshot.maxItems !== null && snapshot.currentItems >= snapshot.maxItems;
}
