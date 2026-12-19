import type { NextFunction, Request, Response } from "express";

/**
 * Postgres cannot encode U+0000 in a text parameter. Without this guard a
 * `%00` in a route/query value or a NUL in a JSON field reached the driver and
 * came back as a generic 500 with a full stack trace in the logs. Refuse it at
 * the boundary instead, as caller error.
 */
function hasNul(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\u0000");
  if (Array.isArray(value)) return value.some(hasNul);
  if (value && typeof value === "object") {
    return Object.entries(value).some(
      ([key, nested]) => key.includes("\u0000") || hasNul(nested),
    );
  }
  return false;
}

export function rejectNulBytes(req: Request, res: Response, next: NextFunction) {
  // The raw URL keeps the percent-encoding, so both forms need checking.
  if (req.originalUrl.includes("%00") || (req.body && hasNul(req.body))) {
    res.status(400).json({ error: "Invalid characters" });
    return;
  }
  next();
}
