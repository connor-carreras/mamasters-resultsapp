import { Router } from "express";
import { runQuery } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as gender from "../queries/gender.js";
import * as classQ from "../queries/class.js";
import * as overall from "../queries/overall.js";
import { ARCHIVE_SEASONS } from "./lookups.js";

const router = Router();

router.get("/by-gender", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    const race = String(req.query.race ?? "");
    if (!season || !race) return res.status(400).json({ error: "season and race required" });

    const isArchive = ARCHIVE_SEASONS.has(season);
    const groupsSql = isArchive ? gender.q_get_genders_archive(race) : gender.q_get_genders(race);
    const groups = await runQuery<{ gender_header: string; gender: string }>(groupsSql);

    const sections = await Promise.all(
      groups.map(async (g) => {
        const sql = isArchive
          ? gender.q_select_results_by_gender_archive(race, g.gender)
          : gender.q_select_results_by_gender(race, g.gender);
        const rows = await runQuery(sql);
        return {
          header: `${g.gender_header} - Overall Individual Results`,
          gender: g.gender,
          rows: jsonSafe(rows),
        };
      })
    );

    res.json({ sections });
  } catch (err) {
    next(err);
  }
});

router.get("/by-class", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    const race = String(req.query.race ?? "");
    if (!season || !race) return res.status(400).json({ error: "season and race required" });

    const isArchive = ARCHIVE_SEASONS.has(season);
    const listSql = isArchive ? classQ.q_class_list_archive(race) : classQ.q_class_list(race);
    const classes = await runQuery<{ gender_header: string; gender: string; raceclass: number | string }>(listSql);

    const sections = await Promise.all(
      classes.map(async (c) => {
        const raceclass = String(c.raceclass);
        const sql = isArchive
          ? classQ.q_class_results_archive(race, c.gender, raceclass)
          : classQ.q_class_results(race, c.gender, raceclass);
        const rows = await runQuery(sql);
        return {
          header: `${c.gender_header} Class ${raceclass} Results`,
          gender: c.gender,
          raceclass,
          rows: jsonSafe(rows),
        };
      })
    );

    res.json({ sections });
  } catch (err) {
    next(err);
  }
});

router.get("/overall", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    const race = String(req.query.race ?? "");
    if (!season || !race) return res.status(400).json({ error: "season and race required" });

    if (ARCHIVE_SEASONS.has(season)) {
      return res.json({
        archive: true,
        message:
          "Overall Results are not available for archival races (races held prior to the 2024-2025 season). Choose Results by Gender or Results by Class instead.",
      });
    }

    const rows = await runQuery(overall.q_select_overall_results(race));
    res.json({ archive: false, rows: jsonSafe(rows) });
  } catch (err) {
    next(err);
  }
});

export default router;
