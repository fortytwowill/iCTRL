import type { NextFunction, Request, Response } from "express";

/** A page that frames the application could steer a signed-in person's clicks into it. */
export function noFraming(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Frame-Options", "DENY");
  next();
}
