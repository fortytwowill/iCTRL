import type { Response } from "express";
import type { AuthRequest } from "./auth-middleware.js";
import { logError } from "./error-reporting.js";
import { ConflictError, RequestError } from "./errors.js";
import type { Refusal } from "./rate-limit.js";
import { violatedConstraint } from "./unique-violation.js";

/**
 * The tail of every handler's catch: a refusal the handler threw on purpose answers with its
 * own message and status; anything else is logged under `route` and answered with `fallback`.
 * `constraints` names the refusal that each violated database constraint stands for.
 */
export function sendRouteError(
  res: Response,
  error: unknown,
  route: string,
  fallback: string,
  constraints: Record<string, RequestError | ConflictError> = {},
): void {
  const violated = violatedConstraint(error);
  const refusal = (violated && constraints[violated]) || error;
  if (refusal instanceof RequestError || refusal instanceof ConflictError) {
    res.status(refusal instanceof RequestError ? 400 : 409).json({ error: refusal.message });
    return;
  }
  logError(`${route} failed`, error, (res.req as AuthRequest | undefined)?.organizationId);
  res.status(500).json({ error: fallback });
}

export function sendTooMany(res: Response, { refusal, retryAfter }: Refusal): void {
  res.set("Retry-After", String(retryAfter)).status(429).json({ error: refusal });
}
