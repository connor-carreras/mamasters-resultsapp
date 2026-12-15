// Ported verbatim from class_queries.py

import { sql, type Query } from "../lib/db.js";

export const q_medals_list = (selected_option: string): Query => sql`
select
  sum(case when race_rank_by_gender_class <= 3 then 1 else 0 end) as total_medals,
  sum(case when race_rank_by_gender_class = 1 then 1 else 0 end) as total_gold,
  sum(case when race_rank_by_gender_class = 2 then 1 else 0 end) as total_silver,
  sum(case when race_rank_by_gender_class = 3 then 1 else 0 end) as total_bronze
  from results_by_class_vw
where racekey = ${selected_option}
`;

export const q_class_list = (selected_option: string): Query => sql`
select case when gender = 'F' then 'Women' when gender = 'M' then 'Men' end as gender_header, gender, raceclass::integer as raceclass
from (
select distinct gender, class as raceclass
from results_vw where racekey=${selected_option} and class not like 'U%') order by 2, 3 desc
`;

export const q_class_list_archive = (selected_option: string): Query => sql`
select case when gender = 'F' then 'Women' when gender = 'M' then 'Men' when gender = 'Junior F' then 'Junior Women' when gender = 'Junior M' then 'Junior Men'end as gender_header, gender, raceclass as raceclass
from (
select distinct gender, class as raceclass
from archive_results_by_class where racename=${selected_option}) order by 2, 3 desc
`;

export const q_class_results_exist = (selected_option: string): Query => sql`
select count(*) as num_records from results_by_class
where racekey = ${selected_option}
`;

export const q_class_results = (selected_option: string, gender: string, raceclass: string | number): Query => sql`
select
race_rank_by_gender_class,
name,
class,
gender,
run1,
run2,
total,
worldcup_points_by_gender_class,
race_points
from results_by_class
where racekey=${selected_option} and insert_ts = (select max(insert_ts) from results_by_class where racekey=${selected_option})
and gender = ${gender}
and class = ${raceclass}
order by race_rank_by_gender_class, run1, run2
`;

export const q_class_results_archive = (selected_option: string, gender: string, raceclass: string | number): Query => sql`
select
place,
name,
class,
gender,
run1,
run2,
total,
worldcup_points_by_class,
time_diff_class
from archive_results_by_class
where racename = ${selected_option}
and gender = ${gender}
and class = ${raceclass}
order by place, run1, run2
`;

export const q_class_insert = (selected_option: string, selected_season: string): Query => sql`
insert into results_by_class
with results_with_dsq as (
select raceseries, division, mountain, racekey, racetype, racedate, bib, name, ussanumber, class, gender, ingest_ts, season, run1_dnf, run2_dnf,
run2,
run2_dsq,
run1,
run1_dsq,
case when (run1_dsq is not null or run2_dsq is not null) then null else total end as total
from results_vw where racekey = ${selected_option}
)

, ranked_results as (
select *,
rank() over (partition by racekey, gender, class order by total) as race_rank_by_gender_class
from results_with_dsq
)

, wc_points as (
select r.*,
ifnull(p.points,0) as worldcup_points_by_gender_class
from ranked_results r
left join worldcup_points p
on r.race_rank_by_gender_class = p.place
)

, corrected_points as (
select raceseries, division, mountain, racekey, racetype, racedate, bib, name, ussanumber, class, gender, run1, run2, total, ingest_ts, season, run1_dsq, run2_dsq, run1_dnf, run2_dnf,
case when total is null then null else race_rank_by_gender_class end as race_rank_by_gender_class,
case when total is null then 0 else worldcup_points_by_gender_class end as worldcup_points_by_gender_class
from wc_points
)

, members as (
select cp.*,
case when m.ussanum is not null then 'Y' else 'N' end as member_status
from corrected_points cp
left join
(select * from members_vw where season = ${selected_season}) m
on cp.ussanumber = m.ussanum
)

, fastest_total as (
select min(total) as winning_time, gender, racetype
from results_vw
where racekey = ${selected_option}
group by all
)

select
a.season,
a.mountain,
a.racekey,
a.racetype,
a.racedate,
a.name,
a.ussanumber,
a.class,
a.gender,
case when run1_dsq = '1' then 'DSQ'
when run1_dnf = 1 then 'DNF'
when run1 is null and run2 is null then 'DNS'
when run1 is null and run2 is not null then 'DNS'
else floor(a.run1::integer/60000)::integer || ':' || substring(lpad((trunc(((a.run1::integer-(floor(a.run1::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) end as run1,
case
when run2_dsq = '1' then 'DSQ'
when run2_dnf = 1 then 'DNF'
when run1 is null and run2 is null then 'DNS'
when run2 is null and run1 is not null then 'DNS'
else floor(a.run2::integer/60000)::integer || ':' || substring(lpad((trunc(((a.run2::integer-(floor(a.run2::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) end as run2,
floor(a.total::integer/60000)::integer || ':' || substring(lpad((trunc(((a.total::integer-(floor(a.total::integer/60000)::integer*60000)::integer)/1000)*100)/100)::decimal(4,2)::text, 12, '0'),8) as total,
a.worldcup_points_by_gender_class,
a.race_rank_by_gender_class,
round((((a.total::numeric/1000)/(a.winning_time::numeric/1000))-1) * f.f_value,2) as race_points,
a.member_status,
date_trunc('second', current_localtimestamp()) as insert_ts
from
(select m.*, t.winning_time
from members m, fastest_total t
where m.racetype = t.racetype
and m.gender = t.gender) a
inner join (select * from f_values where season = ${selected_season}) f
on a.racetype = f.discipline
`;
