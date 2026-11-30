import type { NextFunction, Request, Response } from "express";

declare global {
  namespace Express {
    interface Request {
      /** The change comes from the user's assistant (JacksonBot), which uses the API with the user's own login and says so. */
      byJackson: boolean;
    }
  }
}

/**
 * A request that says X-Changed-By: jackson comes from the user's assistant on their phone. It may only add a mark
 * the user can tap away (see services/jacksonMark), so a request that claims it falsely changes nothing else.
 */
export function changedByMiddleware(req: Request, _res: Response, next: NextFunction) {
  req.byJackson = req.get("X-Changed-By") === "jackson";
  next();
}
