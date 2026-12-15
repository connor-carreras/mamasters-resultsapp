import { Router } from "express";
import { runQuery } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as racer from "../queries/racer.js";

const router = Router();

router.get("/lookup", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    const name = String(req.query.name ?? "");
    if (!season || !name) return res.status(400).json({ error: "season and name required" });

    const [bestDisciplineRows, bestResultRows, similarRows, allResults, slalom, gs, sg] =
      await Promise.all([
        runQuery<{ best_discipline: string }>(racer.q_best_discipline(name, season)),
        runQuery<{ racekey: string; description: string }>(racer.q_best_result(name, season)),
        runQuery(racer.q_similar_racers(name, season)),
        runQuery(racer.q_racer_results(name, season)),
        runQuery(racer.q_by_discipline(name, season, "Slalom")),
        runQuery(racer.q_by_discipline(name, season, "Giant Slalom")),
        runQuery(racer.q_by_discipline(name, season, "Super-G")),
      ]);

    res.json({
      bestDiscipline: bestDisciplineRows[0]?.best_discipline ?? null,
      bestResult: bestResultRows[0] ?? null,
      similar: jsonSafe(similarRows),
      results: {
        all: jsonSafe(allResults),
        slalom: jsonSafe(slalom),
        giantSlalom: jsonSafe(gs),
        superG: jsonSafe(sg),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
