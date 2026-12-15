import { Router } from "express";
import { runQuery } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import * as pacup from "../queries/pacup.js";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    if (!season) return res.status(400).json({ error: "season required" });

    const classes = await runQuery<{ gender_header: string; gender: string; ability_class: string }>(
      pacup.q_class_list(season)
    );

    const sections = await Promise.all(
      classes.map(async (c) => {
        const rows = await runQuery(pacup.q_pa_cup_2025(season, c.gender, c.ability_class));
        return {
          header: `${c.gender_header} ${c.ability_class} Results`,
          gender: c.gender,
          abilityClass: c.ability_class,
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
