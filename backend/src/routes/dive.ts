import { Router } from "express";
import { requireBoard } from "../middleware/auth.js";

const router = Router();
router.use(requireBoard);

// Returns a one-shot embed-session URL for the MotherDuck Dive iframe.
router.post("/embed-session", async (_req, res, next) => {
  try {
    const token = process.env.CONNOR_MD_PROD_TOKEN;
    const username = process.env.CONNOR_MD_PROD_USER;
    const diveId = process.env.DIVE_ID;
    if (!token || !username || !diveId) {
      return res.status(500).json({
        error:
          "Dive embed not configured. Set CONNOR_MD_PROD_TOKEN, CONNOR_MD_PROD_USER, and DIVE_ID in .env.",
      });
    }

    const r = await fetch(`https://api.motherduck.com/v1/dives/${diveId}/embed-session`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username }),
    });

    if (!r.ok) {
      const text = await r.text();
      return res.status(502).json({ error: `MotherDuck embed error: ${text}` });
    }

    const body = (await r.json()) as { session: string };
    res.json({ url: `https://embed-motherduck.com/sandbox/#session=${body.session}` });
  } catch (err) {
    next(err);
  }
});

export default router;
