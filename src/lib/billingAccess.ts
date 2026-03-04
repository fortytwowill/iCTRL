export type BillingUserRole = "admin" | "user" | "master_admin" | "read_only" | null | undefined;

type SubscribeAccessArgs = {
  role: BillingUserRole;
  isBillingOwner: boolean;
  subscriptionStatus: string | null | undefined;
};

export function canManageBilling(role: BillingUserRole): boolean {
  return role === "master_admin";
}

export function canAccessBillingPlan(role: BillingUserRole): boolean {
  return canManageBilling(role);
}

export function shouldShowBillingNav(role: BillingUserRole): boolean {
  return canAccessBillingPlan(role);
}

export function shouldShowBillingPlanCta(role: BillingUserRole): boolean {
  return canAccessBillingPlan(role);
}

export function canAccessSubscribePage({
  role,
  isBillingOwner,
  subscriptionStatus,
}: SubscribeAccessArgs): boolean {
  if (canManageBilling(role)) return true;

  return (
    role === "read_only" &&
    isBillingOwner &&
    (subscriptionStatus === "canceled" || subscriptionStatus === "expired")
  );
}

export function getUnauthorizedBillingRedirect(): "/" {
  return "/";
}

export function getBillingPermissionMessage(role: BillingUserRole): string {
  if (role === "master_admin") return "";
  return "Only master_admin can manage billing changes (upgrade, downgrade, or cancellation).";
}
