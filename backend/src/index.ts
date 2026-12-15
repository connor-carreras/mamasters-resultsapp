import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import session from "express-session";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { randomBytes } from "node:crypto";

import { csrfProtection } from "./lib/csrf.js";
import { createSessionStore } from "./lib/sessionStore.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import authRouter from "./routes/auth.js";
import lookupsRouter from "./routes/lookups.js";
import resultsRouter from "./routes/results.js";
import teamRouter from "./routes/team.js";
import racerRouter from "./routes/racer.js";
import pacupRouter from "./routes/pacup.js";
import finalsAbilityRouter from "./routes/finalsAbility.js";
import seasonRouter from "./routes/season.js";
import awardsRouter from "./routes/awards.js";
import adminRouter from "./routes/admin.js";
import pdfsRouter from "./routes/pdfs.js";
import diveRouter from "./routes/dive.js";

const app = express();
const PORT = Number(process.env.PORT ?? 4000);

// The dev fallback secret below is public (it's in this file), so anyone could
// forge an Admin session cookie with it. Refuse to boot in production without
// a real one rather than silently running insecure.
if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be set in production");
}

// Render (and most managed hosts) terminate TLS at a front-door proxy and
// forward to the app over plain HTTP. Without `trust proxy`, Express sees an
// HTTP request and refuses to set cookies marked `secure: true` — that breaks
// both the session cookie and the CSRF cookie, manifesting as a 403 "Invalid
// CSRF token" on every POST. Trusting the proxy makes Express honor the
// X-Forwarded-Proto header and treat the request as secure.
app.set("trust proxy", 1);

// Standard security headers. The CSP is written for this app — the built
// index.html has no inline scripts, and the only third-party origins are Google
// Fonts (index.css @import) and the Board Data Dive iframe. It ships REPORT-ONLY:
// browsers log violations to the console instead of blocking, until it has been
// checked against real pages. Flip `reportOnly` to false to enforce.
app.use(
  helmet({
    contentSecurityPolicy: {
      reportOnly: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Radix and a few `style={{}}` props set inline styles.
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        frameSrc: ["https://embed-motherduck.com"],
        frameAncestors: ["'none'"],
        // Browsers ignore this directive in report-only mode, and it means nothing on http://localhost.
        upgradeInsecureRequests: null,
      },
    },
  })
);

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json({ limit: "5mb" }));
app.use(cookieParser());
app.use(
  session({
    // Redis when REDIS_URL is set; otherwise express-session's MemoryStore (dev).
    store: await createSessionStore(),
    secret: process.env.SESSION_SECRET ?? "dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);
app.use(csrfProtection());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, hasToken: Boolean(process.env.RACING_MD_TOKEN) });
});

// Mounted after /api/health so Render's health check is never rate limited.
app.use("/api", apiLimiter);

app.use("/api/auth", authRouter);
app.use("/api/lookups", lookupsRouter);
app.use("/api/results", resultsRouter);
app.use("/api/team", teamRouter);
app.use("/api/racer", racerRouter);
app.use("/api/pacup", pacupRouter);
app.use("/api/finals-ability", finalsAbilityRouter);
app.use("/api/season", seasonRouter);
app.use("/api/awards", awardsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/pdfs", pdfsRouter);
app.use("/api/dive", diveRouter);

// Single-service deploy: serve the built SPA out of the same Node process.
// Resolved relative to this file (backend/dist/index.js → ../../frontend/dist)
// so the CWD doesn't matter. We only mount if the bundle is actually present —
// in dev the SPA lives behind Vite and these handlers shouldn't intercept.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPA_DIR = path.resolve(__dirname, "../../frontend/dist");
if (existsSync(SPA_DIR)) {
  app.use(express.static(SPA_DIR));
  // SPA fallback. Mounted AFTER every /api/* router so it never swallows API
  // calls. `app.use` instead of `app.get("*", ...)` avoids the path-to-regexp
  // edge case where `*` is treated as a route pattern; this matcher fires on
  // any request that fell through above (which here means anything that
  // didn't match a static file or an /api route).
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(SPA_DIR, "index.html"));
  });
}

// Every unhandled error is logged under a short ref. Anonymous visitors get only
// the ref — raw messages can carry MotherDuck/SQL internals. Signed-in Admin and
// Board sessions still get the detail, which the upload and schedule pages rely
// on to explain a bad file.
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const ref = randomBytes(3).toString("hex");
  console.error(`[err ${ref}] ${req.method} ${req.originalUrl}`, err);
  const detail = err instanceof Error ? err.message : "Unknown error";
  const error = req.session?.role
    ? `${detail} (ref ${ref})`
    : `Something went wrong (ref ${ref}).`;
  res.status(500).json({ error });
});

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
