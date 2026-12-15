import { Router } from "express";
import { runQuery, sql } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";

const router = Router();

const ARCHIVE_SEASONS = new Set([
  "2023-2024",
  "2022-2023",
  "2021-2022",
  "2020-2021",
  "2019-2020",
  "2018-2019",
  "2017-2018",
]);

router.get("/seasons", async (_req, res, next) => {
  try {
    const rows = await runQuery<{ season: string }>(sql`
      select distinct season from schedule
      where season is not null
      order by season desc
    `);
    res.json(rows.map((r) => r.season));
  } catch (err) {
    next(err);
  }
});

router.get("/races", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.json([]);
    const query = ARCHIVE_SEASONS.has(season)
      ? sql`select distinct(racename) as race from schedule where season = ${season} order by 1`
      : sql`select distinct(racekey) as race from results_by_gender_vw where season = ${season} order by 1`;
    const rows = await runQuery<{ race: string }>(query);
    res.json(rows.map((r) => r.race));
  } catch (err) {
    next(err);
  }
});

// Races eligible for team scoring (modern seasons only)
router.get("/team-races", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.json([]);
    const rows = await runQuery<{ race: string }>(
      sql`select distinct(racekey) as race from results_vw where season = ${season} order by 1`
    );
    res.json(rows.map((r) => r.race));
  } catch (err) {
    next(err);
  }
});

// Races for the schedule editor / upload-results dropdown — comes from the schedule table
router.get("/scheduled-races", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.json([]);
    const rows = await runQuery<{ racename: string }>(
      sql`select racename from schedule where season = ${season} order by racedate`
    );
    res.json(rows.map((r) => r.racename));
  } catch (err) {
    next(err);
  }
});

router.get("/racers", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.json([]);
    const rows = await runQuery<{ name: string }>(
      sql`select distinct(name) as name from results_by_gender_vw where season = ${season} order by 1`
    );
    res.json(rows.map((r) => r.name));
  } catch (err) {
    next(err);
  }
});

// Returns metadata about whether a season is "archive-only" — drives UI conditionals
router.get("/season-meta", (req, res) => {
  const season = String(req.query.season ?? "");
  res.json({
    season,
    isArchive: ARCHIVE_SEASONS.has(season),
  });
});

// Returns the scoring-report options that actually have data for the given race,
// so the dropdown never offers a report that would render empty.
//
// Modern and archive seasons live in different tables with different key columns
// (`results_*.racekey` vs `archive_results_*.racename`), so the probe has to
// branch on the season. Archive seasons always include "Overall Results" because
// /results/overall answers those with an explanatory message rather than a table
// — dropping the option would hide that message entirely.
router.get("/scoring-options", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    const season = String(req.query.season ?? "");
    if (!race) return res.json([]);

    if (ARCHIVE_SEASONS.has(season)) {
      const rows = await runQuery<{ scoring_type: string }>(sql`
        select scoring_type from (
          select case when exists (from archive_results_by_class  where racename = ${race}) then 'Results by Class'  end as scoring_type
          union all
          select case when exists (from archive_results_by_gender where racename = ${race}) then 'Results by Gender' end as scoring_type
        ) where scoring_type is not null
      `);
      const options = rows.map((r) => r.scoring_type);
      options.push("Overall Results");
      return res.json(options.sort());
    }

    const rows = await runQuery<{ scoring_type: string }>(sql`
      select scoring_type from (
        select case when exists (from results_by_class  where racekey = ${race}) then 'Results by Class'  end as scoring_type
        union all
        select case when exists (from results_by_gender where racekey = ${race}) then 'Results by Gender' end as scoring_type
        union all
        select case when exists (from results_overall   where racekey = ${race}) then 'Overall Results'   end as scoring_type
      ) where scoring_type is not null
      order by 1
    `);
    res.json(rows.map((r) => r.scoring_type));
  } catch (err) {
    next(err);
  }
});

router.get("/schedule", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.json([]);
    const rows = await runQuery(sql`select * from schedule where season = ${season}`);
    res.json(jsonSafe(rows));
  } catch (err) {
    next(err);
  }
});

export { ARCHIVE_SEASONS };
export default router;
