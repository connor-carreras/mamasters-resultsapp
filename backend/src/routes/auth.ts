import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { clearCsrfCookie, issueCsrfToken } from "../lib/csrf.js";
import { loginLimiter } from "../middleware/rateLimit.js";
import type { Role } from "../middleware/auth.js";

const router = Router();

/** Constant-time string comparison. Hashing first makes both inputs 32 bytes,
 *  so neither a mismatch nor the secret's length leaks through timing. */
function safeEqual(supplied: string, secret: string | undefined): boolean {
  if (!secret) return false;
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

router.get("/me", (req, res) => {
  res.json({ role: req.session?.role ?? null });
});

// The only place an anonymous visitor gets a session: the frontend calls this
// right before its first POST (in practice, login). That pre-login session is
// short-lived; login regenerates it into a normal 7-day one.
const PRE_LOGIN_MAX_AGE = 2 * 60 * 60 * 1000;
router.get("/csrf", (req, res) => {
  if (!req.session.role) req.session.cookie.maxAge = PRE_LOGIN_MAX_AGE;
  issueCsrfToken(req, res);
  res.json({ ok: true });
});

router.post("/login", loginLimiter, (req, res, next) => {
  const { password } = req.body ?? {};
  if (typeof password !== "string") {
    return res.status(400).json({ error: "Password required" });
  }

  // Evaluate both so the response time doesn't depend on which one matched.
  const isAdmin = safeEqual(password, process.env.APP_PASSWORD);
  const isBoard = safeEqual(password, process.env.BOARD_PASSWORD);
  const role: Role = isAdmin ? "Admin" : isBoard ? "Board" : null;

  if (!role) {
    console.warn(`[auth] failed login ip=${req.ip} at=${new Date().toISOString()}`);
    return res.status(401).json({ error: "Invalid password. Access denied." });
  }

  // New session ID on privilege change (prevents session fixation). Regenerating
  // drops the old CSRF token, so mint a fresh one and re-set its cookie in this
  // same response — otherwise every POST after login would 403.
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.role = role;
    issueCsrfToken(req, res, { rotate: true });
    res.json({ role });
  });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    clearCsrfCookie(res);
    res.json({ ok: true });
  });
});

export default router;
