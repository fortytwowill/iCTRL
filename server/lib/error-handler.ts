import type { ErrorRequestHandler } from "express";
import type { AuthRequest } from "./auth-middleware.js";
import { logError } from "./error-reporting.js";

/**
 * Last in the chain. Express's own handler answers an error nobody caught with an HTML page,
 * stack included outside production. This answers in the shape the caller reads, and says
 * nothing technical.
 */
export const handleUncaughtError: ErrorRequestHandler = (err, req, res, next) => {
  // The answer has started: only Express can end it now, by closing the connection.
  if (res.headersSent) {
    next(err);
    return;
  }
  const claimed = Number(err?.status ?? err?.statusCode);
  const status = claimed >= 400 && claimed < 500 ? claimed : 500;
  if (status === 500) logError("Unhandled request error", err, (req as AuthRequest).organizationId);
  const message =
    status === 500 ? "Something went wrong" : status === 413 ? "Request too large" : "Invalid request";
  if (req.originalUrl.startsWith("/api")) res.status(status).json({ error: message });
  else res.status(status).type("text/plain").send(message);
};
