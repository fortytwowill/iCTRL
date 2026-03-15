import { supabase } from "@/integrations/supabase/client";

export type EffectivePlan = "pending" | "trial" | "expired" | "starter" | "business" | "enterprise";

export interface PlanLimitsSnapshot {
  plan: EffectivePlan;
  enforcementPlan: EffectivePlan;
  maxUsers: number | null;
  maxItems: number | null;
  currentUsers: number;
  pendingInvitations: number;
  currentItems: number;
}

export async function getPlanLimitsSnapshot(): Promise<PlanLimitsSnapshot> {
  const [{ data: planData, error: planError }, { data: enforcementPlanData, error: enforcementPlanError }] =
    await Promise.all([
      supabase.rpc("get_effective_plan"),
      supabase.rpc("get_limit_enforcement_plan"),
    ]);
  if (planError) throw planError;
  if (enforcementPlanError) throw enforcementPlanError;

  const plan = (planData as EffectivePlan) ?? "expired";
  const enforcementPlan = (enforcementPlanData as EffectivePlan) ?? plan;

  const { data: orgIdData, error: orgIdError } = await supabase.rpc("get_current_organization_id");
  if (orgIdError) throw orgIdError;
  if (!orgIdData) throw new Error("No organization found");
  const organizationId = orgIdData as string;

  const [{ data: orgUsers, error: usersError }, { data: orgInvitations, error: invitesError }] = await Promise.all([
    supabase.rpc("get_organization_users"),
    supabase.rpc("get_organization_invitations"),
  ]);
  if (usersError) throw usersError;
  if (invitesError) throw invitesError;

  const { count: itemsCount, error: itemsError } = await supabase
    .from("items")
    .select("item_code", { count: "exact", head: true })
    .eq("organization_id", organizationId);
  if (itemsError) throw itemsError;

  const pendingEmails = new Set(
    (orgInvitations || [])
      .filter((invitation) => invitation.status.trim().toLowerCase() === "pending")
      .map((invitation) => invitation.email.trim().toLowerCase())
      .filter(Boolean)
  );

  const activeUsersCount = (orgUsers || []).filter(
    (user) => !pendingEmails.has(user.email.trim().toLowerCase())
  ).length;

  const pendingInvitesCount = pendingEmails.size;

  let maxUsers: number | null = null;
  let maxItems: number | null = null;

  if (enforcementPlan !== "pending" && enforcementPlan !== "expired") {
    const { data: limitsRow, error: limitsError } = await supabase
      .from("plan_limits")
      .select("max_users, max_items")
      .eq("plan", enforcementPlan)
      .maybeSingle();
    if (limitsError) throw limitsError;
    maxUsers = limitsRow?.max_users ?? null;
    maxItems = limitsRow?.max_items ?? null;
  }

  return {
    plan,
    enforcementPlan,
    maxUsers,
    maxItems,
    currentUsers: activeUsersCount,
    pendingInvitations: pendingInvitesCount,
    currentItems: itemsCount ?? 0,
  };
}

export function isUserLimitReached(snapshot: PlanLimitsSnapshot): boolean {
  return snapshot.maxUsers !== null && (snapshot.currentUsers + snapshot.pendingInvitations) >= snapshot.maxUsers;
}

export function isItemLimitReached(snapshot: PlanLimitsSnapshot): boolean {
  return snapshot.maxItems !== null && snapshot.currentItems >= snapshot.maxItems;
}
