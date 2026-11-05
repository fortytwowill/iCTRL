import type { NextFunction, Request, Response } from "express";

/**
 * A server-chosen body cap for the unauthenticated `/api/auth` surface.
 *
 * `server/index.ts` mounts `express.json({ limit: '1mb' })` *after* all three
 * `/api/auth` mounts, and it has to: better-auth reads the raw request stream,
 * so parsing first leaves it consumed and sign-in fails. The consequence was
 * that the one surface an anonymous client can reach — sign-in, sign-up,
 * forget-password, magic-link — had no cap at all, letting the caller size the
 * pre-authentication allocation in the single process that serves every tenant.
 *
 * This middleware closes that without touching the stream: it reads headers
 * only, so better-auth still receives the body unread.
 *
 * It is a ceiling on the *declared* length. The actual bytes are already held
 * to that declaration downstream — better-call's `get_raw_body` counts each
 * chunk and errors once the total passes `content-length` — so a request that
 * declares a small body and then sends a large one is cut off at the
 * declaration, not at our cap. The two together are what make the cap real,
 * which is why a body with no usable declaration is refused outright below.
 */

/** 64 KiB. Every body on this surface is a handful of short fields. */
export const AUTH_BODY_LIMIT_BYTES = 64 * 1024;

/** Methods that carry no body, so there is nothing to cap. */
const BODYLESS_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function limitAuthBody(req: Request, res: Response, next: NextFunction) {
  if (BODYLESS_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  // A chunked body declares no length, so neither this cap nor better-call's
  // per-chunk check has a number to hold it to: `get_raw_body` falls back to
  // its own `body_size_limit`, which `toNodeHandler` never sets, leaving the
  // stream unbounded. No better-auth client sends one — `fetch` with a string
  // body always sets content-length — so requiring a length costs nothing.
  if (req.headers["transfer-encoding"] !== undefined) {
    res
      .status(411)
      .json({ error: "Content-Length is required on this endpoint" });
    return;
  }

  const declared = req.headers["content-length"];

  // No length and no transfer-encoding means no body at all.
  if (declared === undefined) {
    next();
    return;
  }

  // Node collapses duplicate Content-Length headers into one comma-joined
  // value, which `Number` rejects, and so do we: an ambiguous length is not a
  // length. `Number("")` is 0, so the empty case is screened first.
  const length = declared.trim() === "" ? Number.NaN : Number(declared);

  if (!Number.isInteger(length) || length < 0) {
    res.status(400).json({ error: "Invalid Content-Length" });
    return;
  }

  if (length > AUTH_BODY_LIMIT_BYTES) {
    res.status(413).json({
      error: `Request body must not exceed ${AUTH_BODY_LIMIT_BYTES} bytes`,
    });
    return;
  }

  next();
}
