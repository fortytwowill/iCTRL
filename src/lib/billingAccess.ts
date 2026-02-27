export type BillingUserRole = "admin" | "user" | "master_admin" | "read_only" | null | undefined;

export function canManageBilling(role: BillingUserRole): boolean {
  return role === "master_admin";
}

export function getBillingPermissionMessage(role: BillingUserRole): string {
  if (role === "master_admin") return "";
  return "Only master_admin can manage billing changes (upgrade, downgrade, or cancellation).";
}
