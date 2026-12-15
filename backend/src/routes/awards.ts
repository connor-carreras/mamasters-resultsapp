import { Router } from "express";
import { runQuery, sql } from "../lib/db.js";
import { listAwards } from "../lib/awards.js";

/** Public, read-only Seasonal Awards data. Writes live in routes/admin.ts. */
const router = Router();

router.get("/options", async (_req, res, next) => {
  try {
    const [awards, seasonRows] = await Promise.all([
      listAwards(),
      runQuery<{ season: string }>(sql`
        select distinct season from award_winners where season is not null order by season desc
      `),
    ]);
    res.json({ awards, seasons: seasonRows.map((r) => r.season) });
  } catch (err) {
    next(err);
  }
});

interface AwardGroup {
  award: string;
  description: string | null;
  first_year: string | null;
  winners: Array<{ season: string; winner_name: string }>;
}

// Both filters are optional; omitting both returns every award's full history
// (the page requires an award choice, where "All awards" sends no award filter).
// Only awards with at least one matching winner come back.
router.get("/", async (req, res, next) => {
  try {
    const award = String(req.query.award ?? "").trim();
    const season = String(req.query.season ?? "").trim();
    const rows = await runQuery<{
      award: string;
      description: string | null;
      first_year: string | null;
      season: string;
      winner_name: string;
    }>(sql`
      select w.award, d.description, d.first_year, w.season, w.winner_name
      from award_winners w
      left join award_descriptions d on d.award = w.award
      where (${award} = '' or w.award = ${award})
        and (${season} = '' or w.season = ${season})
      order by w.award, w.season desc, w.winner_name
    `);

    const groups = new Map<string, AwardGroup>();
    for (const r of rows) {
      let g = groups.get(r.award);
      if (!g) {
        g = { award: r.award, description: r.description, first_year: r.first_year, winners: [] };
        groups.set(r.award, g);
      }
      g.winners.push({ season: r.season, winner_name: r.winner_name });
    }
    res.json([...groups.values()]);
  } catch (err) {
    next(err);
  }
});

export default router;
