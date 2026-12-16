import { sql, sqlRaw, type Query } from "../lib/db.js";
import { ARCHIVE_SEASONS } from "../routes/lookups.js";

// Every race since 2017-18, one row per racer per race, archive + modern seasons
// in one shape. Powers the Racer Lookup page.
//
// - Modern seasons read the live _vw views (latest upload of each race only), so
//   a race whose results were regenerated is never double-counted.
//   results_overall has no view; the same "latest insert" rule is applied here.
// - Archive seasons come from archive_results_*, keyed by racename. Date and
//   discipline are parsed from the name. The archive has a few duplicates (e.g.
//   "2022-03-05 Gore SL" is filed under 2021-2022 and 2022-2023); keep one row
//   per racer per race, preferring the season that matches the race date.
// - Field sizes are computed over the whole race before filtering to a racer.
// - Race points exist only for modern seasons; archive rows carry NULL.

const archiveList = sqlRaw([...ARCHIVE_SEASONS].map((s) => `'${s.replace(/'/g, "''")}'`).join(", "));

const RESULTS_CTE = sql`
with
modern_g as (
  select g.season, g.racekey as race, g.racetype as discipline, g.racedate, g.name, g.class, g.gender,
         g.run1, g.run2, g.total, g.race_rank_by_gender as gender_place, g.race_points,
         max(g.race_rank_by_gender) over (partition by g.racekey, g.gender) as gender_field
  from results_by_gender_vw g
  where g.season not in (${archiveList})
),
modern_c as (
  select racekey as race, name, race_rank_by_gender_class as class_place,
         max(race_rank_by_gender_class) over (partition by racekey, gender, class) as class_field
  from results_by_class_vw
),
modern_o as (
  select race, name, overall_place, max(overall_place) over (partition by race) as overall_field
  from (
    select racekey as race, name, race_rank_overall as overall_place
    from results_overall
    qualify insert_ts = max(insert_ts) over (partition by racekey)
  )
),
modern as (
  select g.season, g.race, g.discipline, g.racedate, g.name, g.class, g.gender, g.run1, g.run2, g.total,
         g.gender_place, g.gender_field, c.class_place, c.class_field, o.overall_place, o.overall_field,
         g.race_points, true as is_modern
  from modern_g g
  left join modern_c c on c.race = g.race and c.name = g.name
  left join modern_o o on o.race = g.race and o.name = g.name
),
archive_raw as (
  select season, racename as race,
         case when regexp_matches(racename, '\\bSL') then 'Slalom'
              when regexp_matches(racename, '\\bSG') then 'Super-G'
              when regexp_matches(racename, '\\bGS') then 'Giant Slalom' end as discipline,
         coalesce(try_strptime(regexp_extract(racename, '^(\\d{4}-\\d{2}-\\d{2})', 1), '%Y-%m-%d'),
                  try_strptime(regexp_extract(racename, '(\\d{1,2} [A-Za-z]{3} \\d{4})', 1), '%d %b %Y'))::date as racedate,
         name, class, gender, run1, run2, total, place as gender_place,
         max(place) over (partition by racename, season, gender) as gender_field
  from archive_results_by_gender
),
archive_g as (
  select * exclude (date_season) from (
    select *,
      case when month(racedate) >= 7 then year(racedate) || '-' || (year(racedate) + 1)
           else (year(racedate) - 1) || '-' || year(racedate) end as date_season
    from archive_raw
  )
  qualify row_number() over (
    partition by race, name order by (season = date_season) desc, gender_place nulls last
  ) = 1
),
archive_c as (
  select race, season, name, class_place, class_field from (
    select racename as race, season, name, place as class_place,
           max(place) over (partition by racename, season, gender, class) as class_field
    from archive_results_by_class
  )
  qualify row_number() over (partition by race, season, name order by class_place nulls last) = 1
),
archive as (
  select g.season, g.race, g.discipline, g.racedate, g.name, g.class, g.gender, g.run1, g.run2, g.total,
         g.gender_place, g.gender_field, c.class_place, c.class_field,
         null::bigint as overall_place, null::bigint as overall_field, null::double as race_points, false as is_modern
  from archive_g g
  left join archive_c c on c.race = g.race and c.season = g.season and c.name = g.name
),
unioned as (select * from modern union all select * from archive),
results as (
  select *,
    not (regexp_matches(coalesce(total, ''), '^\\d+:\\d+(\\.\\d+)?$')
         or regexp_matches(coalesce(total, ''), '^\\d+(\\.\\d+)?$')) as dnf
  from unioned
)
`;

/** Every racer with at least one result, A–Z, with their season range. */
export const q_racers = (): Query => sql`
${RESULTS_CTE}
select name, min(season) as first_season, max(season) as last_season, count(*) as starts
from results
where name is not null
group by name
order by name
`;

/** One racer's races, newest first. */
export const q_racer_races = (name: string): Query => sql`
${RESULTS_CTE}
select season, strftime(racedate, '%Y-%m-%d') as date, race, discipline, class, gender,
       gender_place, gender_field, class_place, class_field, overall_place, overall_field,
       round(race_points::double, 2) as race_points, run1, run2, total, dnf, is_modern
from results
where name = ${name}
order by racedate desc, race
`;
