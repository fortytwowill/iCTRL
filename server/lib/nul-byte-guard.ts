import express, { type NextFunction, type Request, type Response } from "express";

function hasNul(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\u0000");
  if (Array.isArray(value)) return value.some(hasNul);
  if (value && typeof value === "object") {
    return Object.entries(value).some(([key, nested]) => key.includes("\u0000") || hasNul(nested));
  }
  return false;
}

/**
 * Postgres cannot encode U+0000 in a text parameter, so it is refused as a caller mistake. It
 * sees only a body that is already parsed: mount it after the parser, multer included.
 */
export function rejectNulBytes(req: Request, res: Response, next: NextFunction) {
  // The raw URL keeps the percent-encoding, so both forms need checking.
  if (req.originalUrl.includes("%00") || (req.body && hasNul(req.body))) {
    res.status(400).json({ error: "Invalid characters" });
    return;
  }
  next();
}

export const jsonBody = (limit = "100kb") => [express.json({ limit }), rejectNulBytes];
