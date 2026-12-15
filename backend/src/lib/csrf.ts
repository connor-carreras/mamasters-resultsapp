import { randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

declare module "express-session" {
  interface SessionData {
    csrfToken?: string;
  }
}

const COOKIE_NAME = "csrf-token";
const HEADER_NAME = "x-csrf-token";

/**
 * CSRF protection middleware.
 *
 * Pattern: a random token is stored on `req.session.csrfToken` and mirrored to
 * a non-HTTPOnly cookie so the frontend JS can read it. The frontend echoes the
 * value back in an `X-CSRF-Token` header on every state-changing request. We
 * reject any unsafe-method request whose header doesn't match the session value.
 *
 * Same-origin scripts can read the cookie and forward the header; cross-origin
 * scripts can't read it (Same-Origin Policy), so they can't forge a valid POST
 * even if a stale session cookie tags along.
 */
export function csrfProtection() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString("hex");
    }

    // Mirror the token to a JS-readable cookie. Re-set on every request so a
    // browser that lost it (e.g. cleared cookies) gets it back on the next GET.
    res.cookie(COOKIE_NAME, req.session.csrfToken, {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });

    // Safe methods don't change state — let them through unconditionally so the
    // browser has a chance to pick up the cookie before any POST is attempted.
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      return next();
    }

    const supplied = req.get(HEADER_NAME);
    if (!supplied || !timingSafeEqualHex(supplied, req.session.csrfToken)) {
      return res.status(403).json({ error: "Invalid CSRF token" });
    }

    next();
  };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
