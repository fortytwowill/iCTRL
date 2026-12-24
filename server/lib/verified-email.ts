import type { NextFunction, Response } from "express";
import type { AuthRequest } from "./auth-middleware.js";

const CONFIRM_FIRST =
  "Confirm your email address first: sign out, then sign in again to get a confirmation link";

/**
 * Refuses an account whose address was never confirmed. Sign-in already requires it, but
 * a session opened before that rule can still be unproven. Mount after `requireAuth`.
 */
export function requireVerifiedEmail(req: AuthRequest, res: Response, next: NextFunction): void {
  if (req.user?.emailVerified) {
    next();
    return;
  }
  // `message` for callers that read Better Auth's error shape, `error` for the rest.
  res.status(403).json({ code: "EMAIL_NOT_VERIFIED", error: CONFIRM_FIRST, message: CONFIRM_FIRST });
}
