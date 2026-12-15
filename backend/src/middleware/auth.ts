import { Request, Response, NextFunction } from "express";

export type Role = "Admin" | "Board" | null;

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
// Board data is Board-only: an Admin must not reach it, including via the API.
export const requireBoard = requireAuth(["Board"]);
