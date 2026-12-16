import { Router } from "express";
import { runQuery } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as racer from "../queries/racer.js";

/** Public, read-only Racer Lookup data (every race since 2017-18). */
const router = Router();

router.get("/list", async (_req, res, next) => {
  try {
    res.json(jsonSafe(await runQuery(racer.q_racers())));
  } catch (err) {
    next(err);
  }
});

router.get("/races", async (req, res, next) => {
  try {
    const name = String(req.query.name ?? "").trim();
    if (!name) return res.json([]);
    if (name.length > 200) return res.status(400).json({ error: "name too long" });
    res.json(jsonSafe(await runQuery(racer.q_racer_races(name))));
  } catch (err) {
    next(err);
  }
});

export default router;
