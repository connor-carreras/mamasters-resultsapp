import { Router } from "express";
import { runQuery, sql, sqlIdent, type Query } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as season from "../queries/season.js";

const router = Router();

async function getSeasonStats(selected_season: string, source: "results_vw" | "team_results") {
  // `source` is constrained to a literal union by the signature; sqlIdent is a
  // second guard so it can never carry anything but a bare identifier.
  const sourceIdent = sqlIdent(source);
  const dateRows = await runQuery<{ max_date: string; racenames: number }>(
    sql`select max(racedate) as max_date, count(distinct racekey) as racenames from ${sourceIdent} where racekey in(select racename from schedule where counting_season = ${selected_season})`
  );
  const scheduleRows = await runQuery<{ total_races: number; scored_races: number }>(
    sql`select count(*) as total_races, round(count(*)/2)::integer as scored_races from schedule where counting_season = ${selected_season}`
  );

  const stats = jsonSafe({
    maxDate: dateRows[0]?.max_date ?? null,
    raceCount: dateRows[0]?.racenames ?? 0,
    totalRaces: scheduleRows[0]?.total_races ?? 0,
    scoredRaces: scheduleRows[0]?.scored_races ?? 0,
  }) as {
    maxDate: string | null;
    raceCount: number;
    totalRaces: number;
    scoredRaces: number;
  };
  return stats;
}

router.get("/by-team", async (req, res, next) => {
  try {
    const seasonName = String(req.query.season ?? "");
    if (!seasonName) return res.status(400).json({ error: "season required" });

    const stats = await getSeasonStats(seasonName, "team_results");
    const rows = await runQuery(season.q_team_season(seasonName));

    res.json({ stats, rows: jsonSafe(rows) });
  } catch (err) {
    next(err);
  }
});

router.get("/by-gender", async (req, res, next) => {
  try {
    const seasonName = String(req.query.season ?? "");
    const view = String(req.query.view ?? "summary"); // summary | details
    const membersOnly = req.query.membersOnly === "true";
    if (!seasonName) return res.status(400).json({ error: "season required" });

    const stats = await getSeasonStats(seasonName, "results_vw");
    const genders = await runQuery<{ gender_header: string; gender: string }>(season.q_list_genders);

    const sections = await Promise.all(
      genders.map(async (g) => {
        let query: Query;
        if (view === "details") {
          query = membersOnly
            ? season.md_season_by_gender_members_details(stats.scoredRaces, g.gender, seasonName)
            : season.md_season_by_gender_details(stats.scoredRaces, g.gender, seasonName);
        } else {
          query = membersOnly
            ? season.md_season_by_gender_members(stats.scoredRaces, g.gender, seasonName)
            : season.md_season_by_gender(stats.scoredRaces, g.gender, seasonName);
        }
        const rows = await runQuery(query);
        return {
          header: `${g.gender_header} - Overall Season Standings`,
          gender: g.gender,
          rows: jsonSafe(rows),
        };
      })
    );

    res.json({ stats, sections });
  } catch (err) {
    next(err);
  }
});

router.get("/by-class", async (req, res, next) => {
  try {
    const seasonName = String(req.query.season ?? "");
    const view = String(req.query.view ?? "summary"); // summary | details
    const membersOnly = req.query.membersOnly === "true";
    if (!seasonName) return res.status(400).json({ error: "season required" });

    const stats = await getSeasonStats(seasonName, "results_vw");
    const classes = await runQuery<{
      gender_header: string;
      gender: string;
      raceclass: number;
    }>(season.q_class_list(seasonName));

    const sections = await Promise.all(
      classes.map(async (c) => {
        const raceclass = String(c.raceclass);
        let query: Query;
        if (view === "details") {
          query = membersOnly
            ? season.md_season_by_class_details_members(stats.scoredRaces, c.gender, raceclass, seasonName)
            : season.md_season_by_class_details(stats.scoredRaces, c.gender, raceclass, seasonName);
        } else {
          query = membersOnly
            ? season.md_season_by_class_members(stats.scoredRaces, c.gender, raceclass, seasonName)
            : season.md_season_by_class(stats.scoredRaces, c.gender, raceclass, seasonName);
        }
        const rows = await runQuery(query);
        return {
          header: `${c.gender_header} Class ${raceclass} - Overall Season Standings`,
          gender: c.gender,
          raceclass,
          rows: jsonSafe(rows),
        };
      })
    );

    res.json({ stats, sections });
  } catch (err) {
    next(err);
  }
});

export default router;
