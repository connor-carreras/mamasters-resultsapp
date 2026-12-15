import { runQuery, sql } from "./db.js";

/** Every award name: those with a description plus any that only have winners.
 *  Shared by the public Seasonal Awards page and the Admin insert form, so the
 *  dropdowns and the insert validation agree on what an award is. */
export async function listAwards(): Promise<string[]> {
  const rows = await runQuery<{ award: string }>(sql`
    select award from award_descriptions where award is not null
    union
    select award from award_winners where award is not null
    order by 1
  `);
  return rows.map((r) => r.award);
}
