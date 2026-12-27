import type { NextFunction, Response } from "express";
import type { AuthRequest } from "./auth-middleware.js";
import { canWriteOrgData, isOrgAdminRole, isOrgCreatorRole } from "../../shared/org-roles.js";

/**
 * Checks the role that `requireOrg` read for this request, so a demotion applies at once.
 * Without one, because `requireOrg` was not mounted, the answer is a refusal.
 */
function requireOrgRole(allows: (role: string) => boolean, refusal: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (req.orgRole === undefined || !allows(req.orgRole)) {
      res.status(403).json({ error: refusal });
      return;
    }
    next();
  };
}

export const requireOrgWrite = requireOrgRole(
  canWriteOrgData,
  "Your role does not allow changes in this organization",
);

export const requireOrgAdmin = requireOrgRole(isOrgAdminRole, "Organization administrators only");

/** The organisation's creator only: configuration that spends money or reaches third parties. */
export const requireOrgMasterAdmin = requireOrgRole(
  isOrgCreatorRole,
  "Only the organization's master admin can change configuration",
);
