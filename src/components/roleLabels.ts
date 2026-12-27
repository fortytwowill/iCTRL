import type { OrgRole } from "@shared/org-roles";

export const ROLE_LABEL_KEYS: Record<OrgRole, string> = {
  master_admin: "users.roleMasterAdmin",
  admin: "users.roleAdmin",
  user: "users.roleUser",
  read_only: "users.roleReadOnly",
};
