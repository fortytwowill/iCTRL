import { Router } from "express";
import { requireAuth, requireOrg, type AuthRequest } from "./auth-middleware.js";
import { requireOrgWrite } from "./org-write-guard.js";

/**
 * A router for data owned by an organisation. Every route needs a signed-in
 * member of the active organisation; anything but a read also needs a role
 * that may change data. The guards sit here, once, so a new handler cannot
 * be added without them.
 */
export function orgRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireOrg);
  router.use((req: AuthRequest, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") {
      next();
      return;
    }
    return requireOrgWrite(req, res, next);
  });
  return router;
}
