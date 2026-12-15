import { Router } from "express";
import { runQuery } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as team from "../queries/team.js";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    if (!race) return res.status(400).json({ error: "race required" });

    const teams = await runQuery<{
      team: string;
      team_rank: number | null;
      team_total: string;
      points: number;
    }>(team.q_teams_list(race));

    const sections = await Promise.all(
      teams.map(async (t) => {
        const rows = await runQuery(team.q_team_results(race, t.team));
        return {
          team: t.team,
          rank: jsonSafe(t.team_rank),
          total: t.team_total,
          points: jsonSafe(t.points),
          rows: jsonSafe(rows),
        };
      })
    );

    res.json({ sections });
  } catch (err) {
    next(err);
  }
});

export default router;
