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
/**
 * Ensure the session carries a CSRF token and mirror it to the JS-readable
 * cookie. Pass `rotate: true` to mint a fresh token — login does this right
 * after `req.session.regenerate()`, which drops the old one; without it the
 * cookie the browser already holds would fail every later POST with 403.
 */
export function issueCsrfToken(req: Request, res: Response, { rotate = false } = {}) {
  if (rotate || !req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString("hex");
  }
  res.cookie(COOKIE_NAME, req.session.csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

/** Drop the JS-readable token cookie (logout, or a token whose session is gone). */
export function clearCsrfCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export function csrfProtection() {
  return (req: Request, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      // Reads never MINT a token: writing one would create a stored session for
      // every anonymous visitor, crawler, and health check. Tokens are minted
      // only by GET /api/auth/csrf (the frontend calls it right before its first
      // POST) and by login.
      if (req.session.csrfToken) {
        // Re-mirror so a browser that lost the cookie gets it back. The session
        // isn't modified, so nothing is re-saved.
        issueCsrfToken(req, res);
      } else if (req.cookies?.[COOKIE_NAME]) {
        // Cookie left over from a destroyed/expired session — clear it so the
        // frontend knows to fetch a fresh one instead of POSTing a dead token.
        clearCsrfCookie(res);
      }
      return next();
    }

    const supplied = req.get(HEADER_NAME);
    const expected = req.session.csrfToken;
    if (!supplied || !expected || !timingSafeEqualHex(supplied, expected)) {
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
