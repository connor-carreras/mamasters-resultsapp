import { Router } from "express";

const router = Router();

router.get("/me", (req, res) => {
  res.json({ role: req.session?.role ?? null });
});

router.post("/login", (req, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== "string") {
    return res.status(400).json({ error: "Password required" });
  }

  const appPassword = process.env.APP_PASSWORD;
  const boardPassword = process.env.BOARD_PASSWORD;

  if (appPassword && password === appPassword) {
    req.session.role = "Admin";
    return res.json({ role: "Admin" });
  }
  if (boardPassword && password === boardPassword) {
    req.session.role = "Board";
    return res.json({ role: "Board" });
  }
  return res.status(401).json({ error: "Invalid password. Access denied." });
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

export default router;
