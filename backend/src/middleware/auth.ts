import { Request, Response, NextFunction } from "express";

export type Role = "Admin" | null;

declare module "express-session" {
  interface SessionData {
    role?: Role;
  }
}

export function requireAuth(allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const role = req.session?.role ?? null;
    if (!allowed.includes(role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };
}

export const requireAdmin = requireAuth(["Admin"]);

/** True only for a signed-in Admin. Sessions minted before the Board role was
 *  removed may still carry role "Board" in Redis; they count as anonymous. */
export const isAdmin = (req: Request) => req.session?.role === "Admin";
