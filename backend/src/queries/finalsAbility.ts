// Ported verbatim from finals_ability_classes.py

import { sql, type Query } from "../lib/db.js";

export const q_class_list = (selected_season: string): Query => sql`
select case when gender = 'F' then 'Women' when gender = 'M' then 'Men' end as gender_header, gender,
case when ability_class = 'Super Elite' then 1
when ability_class = 'Elite' then 2
when ability_class in('Class A','Class 1') then 3
when ability_class in('Class B','Class 2') then 4
when ability_class in('Class C','Class 3') then 5
when ability_class = 'Class 4' then 6 end as ordering,
ability_class
from (
select distinct gender, ability_class
from ability_classes where season=${selected_season}) order by 2, 3
`;

export const q_ability_scores = (selected_season: string, gender: string, ability_class: string): Query => sql`
with results as (
select racekey, name, ussanumber, gender, ingest_ts, season, run1, run2, run1_dnf, run1_dsq, run2_dnf, run2_dsq,
case when (run1_dsq is not null or run2_dsq is not null) then null else total end as total
from results_vw where racekey in(
select distinct racename from mamasters.schedule where is_ability_scored is true and season = ${selected_season}
)
)

, ability_participants as (
select r.*, p.ability_class
  from results r
inner join
(select * from ability_classes
where gender = ${gender}
and ability_class = ${ability_class}) p
on r.ussanumber = p.ussanum
and r.season = p.season
)

, ranked as (

select r.racekey, r.name, r.gender, r.ability_class,
  case when total is null then null else rank end as race_rank_by_ability_class,
  case when run1_dsq = '1' then 'DSQ'
when run1_dnf = 1 then 'DNF'
when run1 is null and run2 is null then 'DNS'
when run1 is null and run2 is not null then 'DNS'
else floor(run1::integer/60000)::integer || ':' || substring(lpad((trunc(((run1::integer-(floor(run1::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) end as run1,
case
when run2_dsq = '1' then 'DSQ'
when run2_dnf = 1 then 'DNF'
when run1 is null and run2 is null then 'DNS'
when run2 is null and run1 is not null then 'DNS'
else floor(run2::integer/60000)::integer || ':' || substring(lpad((trunc(((run2::integer-(floor(run2::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) end as run2,
floor(total::integer/60000)::integer || ':' || substring(lpad((trunc(((total::integer-(floor(total::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) as total,

  from
(select *,
rank() over (partition by racekey, gender, ability_class order by total) as rank
from ability_participants
) r

)

  select * from ranked;
`;
