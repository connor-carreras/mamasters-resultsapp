import { rateLimit, type Options } from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";
import { isAdmin } from "./auth.js";

/**
 * Both limiters key on `req.ip` (express-rate-limit's default key generator,
 * which also buckets IPv6 by /56). That is only the *visitor's* IP if
 * `app.set("trust proxy", 1)` in index.ts matches Render's proxy chain — if it
 * doesn't, every visitor shares one key and these limits become site-wide.
 * We log `req.ip` whenever a limit trips so that can be checked in the Render log.
 */
function jsonHandler(label: string, error: string) {
  return (req: Request, res: Response, _next: NextFunction, options: Options) => {
    console.warn(`[rate-limit] ${label} limit hit ip=${req.ip} path=${req.originalUrl} at=${new Date().toISOString()}`);
    res.status(options.statusCode).json({ error });
  };
}

/** Login: 5 *failed* attempts per 15 minutes per IP. A correct password never counts. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonHandler("login", "Too many login attempts. Try again in 15 minutes."),
});

/**
 * Everything under /api: 300 requests per 5 minutes per IP — far above what
 * clicking through every report produces. Signed-in Admin sessions skip
 * it so PDF regeneration and schedule edits are never throttled. /api/health is
 * answered before this is mounted, so Render's health check can't trip it.
 */
export const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 300,
  skip: (req) => isAdmin(req),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: jsonHandler("api", "Too many requests — please slow down and try again shortly."),
});
