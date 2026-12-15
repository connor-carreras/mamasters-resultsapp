import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { Disclosure } from "@/components/Disclosure";
import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface TeamSection {
  team: string;
  rank: number | null;
  total: string;
  points: number;
  rows: Array<Record<string, unknown>>;
}

const TEAM_SEASONS = ["2025-2026", "2024-2025"];

export function TeamResultsPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [race, setRace] = useState<string | null>(null);

  const teamData = useQuery({
    queryKey: ["team-results", race],
    queryFn: async () => (await api.get<{ sections: TeamSection[] }>("/team", { params: { race } })).data,
    enabled: Boolean(race),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Results"
        subtitle="Handicapped team scoring with Ghost Racer fill-ins"
      />

      <Disclosure title="Understand team scoring">
        <ol className="list-decimal pl-6 space-y-1">
          <li>Race times for all team members are adjusted by handicap (age and gender).</li>
          <li>A "Ghost Time" is computed from the slowest qualifying handicapped time + 30 seconds.</li>
          <li>Each team's four fastest handicapped times count; missing racers contribute Ghost Times.</li>
          <li>Teams are ranked by total of top four handicapped times.</li>
          <li>World Cup points are awarded based on team finish position.</li>
        </ol>
      </Disclosure>

      <SeasonRaceFilters
        season={season}
        setSeason={(s) => {
          setSeason(s);
          setRace(null);
        }}
        race={race}
        setRace={setRace}
        raceSource="team-races"
        seasons={TEAM_SEASONS}
      />

      {!race && <div className="text-sm text-muted-foreground">No race selected.</div>}

      {race && teamData.isLoading && <div>Loading…</div>}

      {teamData.data?.sections.map((t) => (
        <SectionCard
          key={t.team}
          title={`Rank ${t.rank ?? "—"}: ${t.team}`}
          meta={
            <div className="flex items-center gap-5">
              <span>
                <span className="text-white/60 mr-1.5">Total Time</span>
                {t.total}
              </span>
              <span>
                <span className="text-white/60 mr-1.5">Points</span>
                {t.points}
              </span>
            </div>
          }
          bodyClassName="p-0"
        >
          <DataTable rows={t.rows} />
        </SectionCard>
      ))}
    </div>
  );
}
