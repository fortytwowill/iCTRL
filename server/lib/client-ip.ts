import type { NextFunction, Request, Response } from "express";

/**
 * TRUST_PROXY controls how Express resolves `req.ip`. Off by default: only the
 * socket address can be trusted. Behind a proxy set the hop count or its CIDR,
 * so Express walks X-Forwarded-For from the right and discards the spoofable
 * leftmost entries. `true` trusts every hop and is only safe when the proxy
 * overwrites the header instead of appending to it.
 */
export function trustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (!raw || raw === "false") return false;
  if (raw === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * Better Auth reads the client address from X-Forwarded-For. A caller can set
 * that header itself, and a multi-hop value makes Better Auth refuse to
 * resolve any address at all, collapsing every client into one rate-limit
 * bucket. Replace the header with Express's already-resolved address before
 * the auth handler runs, so the limiter keys on the real peer.
 */
export function clientIp(req: Request, _res: Response, next: NextFunction) {
  if (req.ip) req.headers["x-forwarded-for"] = req.ip;
  next();
}
