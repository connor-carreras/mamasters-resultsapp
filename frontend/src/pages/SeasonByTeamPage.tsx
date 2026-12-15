import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface TeamSeasonResponse {
  stats: { maxDate: string | null; raceCount: number; totalRaces: number; scoredRaces: number };
  rows: Array<Record<string, unknown>>;
}

const SEASON_LIST = ["2025-2026", "2024-2025"];

export function SeasonByTeamPage() {
  const [season, setSeason] = useState<string | null>(null);

  const data = useQuery({
    queryKey: ["season-by-team", season],
    queryFn: async () =>
      (await api.get<TeamSeasonResponse>("/season/by-team", { params: { season } })).data,
    enabled: Boolean(season),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Season Standings"
        subtitle="Team World Cup points totaled across every race of the season"
      />

      <SeasonRaceFilters season={season} setSeason={setSeason} seasons={SEASON_LIST} />

      {data.data && (
        <div className="text-sm space-y-1">
          <h3 className="font-semibold">Scoring Details</h3>
          <ul className="list-disc pl-6">
            <li>
              Standings as of {data.data.stats.maxDate ?? "—"}. There have been {data.data.stats.raceCount}{" "}
              completed races so far.
            </li>
            <li>{season} season has {data.data.stats.totalRaces} races total. All races count.</li>
          </ul>
        </div>
      )}

      {!season && <div className="text-sm text-muted-foreground">No season selected.</div>}

      {data.isLoading && <div>Loading…</div>}
      {data.data && (
        <SectionCard title="Teams - Overall Season Standings" bodyClassName="p-0">
          <DataTable rows={data.data.rows} />
        </SectionCard>
      )}
    </div>
  );
}
