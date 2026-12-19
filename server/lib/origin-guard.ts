import type { NextFunction, Request, Response } from "express";

/**
 * Refuses cross-origin writes to the application's own API routes.
 *
 * CORS only decides who may *read* a response; a form on another site can
 * still cause a cookie-authenticated write. Better Auth checks `Origin` on its
 * own endpoints, but the routers in server/index.ts never did — `SameSite=Lax`
 * on the session cookie was the only thing in the way, and that compares
 * sites rather than origins.
 *
 * A request with no `Origin` is allowed: curl, server-to-server callers and
 * older browsers do not send one, and Better Auth treats it the same way.
 */
function normalise(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

export function createOriginGuard(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins.map(normalise));

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      next();
      return;
    }

    const origin = req.get("origin");
    if (!origin) {
      next();
      return;
    }

    // The API's own origin covers single-origin production, where no extra
    // trusted origins are configured. `req.protocol` honours X-Forwarded-Proto
    // when the deployment has enabled `trust proxy`.
    const ownOrigin = normalise(`${req.protocol}://${req.get("host")}`);
    const value = normalise(origin);
    if (allowed.has(value) || value === ownOrigin) {
      next();
      return;
    }

    res.status(403).json({ error: "Origin not allowed" });
  };
}
