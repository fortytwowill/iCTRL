import type { Response } from "express";
import type { AuthRequest } from "./auth-middleware.js";
import { logError } from "./error-reporting.js";

/** A caller mistake found inside a transaction, answered 400. */
export class RequestError extends Error {}

/** State the caller has to resolve first, answered 409. */
export class ConflictError extends Error {}

/**
 * The tail of every handler's catch: a refusal the handler threw on purpose
 * answers with its own message and status; anything else is logged under
 * `route` and answered with the handler's generic `fallback`.
 */
export function sendRouteError(res: Response, error: unknown, route: string, fallback: string): void {
  if (error instanceof RequestError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.message });
    return;
  }
  logError(`${route} failed`, error, (res.req as AuthRequest | undefined)?.organizationId);
  res.status(500).json({ error: fallback });
}
