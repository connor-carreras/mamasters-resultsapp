import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { Disclosure } from "@/components/Disclosure";
import { DataTable } from "@/components/DataTable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface SeasonResponse {
  stats: { maxDate: string | null; raceCount: number; totalRaces: number; scoredRaces: number };
  sections: Array<{
    header: string;
    gender: string;
    raceclass: string;
    rows: Array<Record<string, unknown>>;
  }>;
}

const SEASON_LIST = ["2025-2026", "2024-2025"];

export function SeasonByClassPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [view, setView] = useState<"summary" | "details">("summary");
  const [membersOnly, setMembersOnly] = useState(false);

  const data = useQuery({
    queryKey: ["season-by-class", season, view, membersOnly],
    queryFn: async () =>
      (
        await api.get<SeasonResponse>("/season/by-class", {
          params: { season, view, membersOnly },
        })
      ).data,
    enabled: Boolean(season),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Season Standings by Class"
        subtitle="World Cup points totaled across the best N races, ranked within each 5-year age class"
      />

      <Disclosure title="Understand seasonal scoring by class">
        <ol className="list-decimal pl-6 space-y-1">
          <li>Only Mid-Atlantic members qualify for overall season awards.</li>
          <li>Class is determined by age on January 1 of the race season.</li>
          <li>Points carry over if a racer moves up in class between seasons (counting races only).</li>
          <li>Minimum 6 starts to qualify.</li>
          <li>World Cup scoring down to 30th place, awarded per 5-year class per race.</li>
          <li>Standings sum the best N race scores (N = ceil(total races / 2)).</li>
        </ol>
      </Disclosure>

      <SeasonRaceFilters season={season} setSeason={setSeason} seasons={SEASON_LIST} />

      {data.data && (
        <div className="text-sm space-y-1">
          <h3 className="font-semibold">Scoring Details</h3>
          <ul className="list-disc pl-6">
            <li>
              Standings as of {data.data.stats.maxDate ?? "—"}. There have been {data.data.stats.raceCount}{" "}
              completed races so far.
            </li>
            <li>Minimum 6 races required to qualify for season scoring.</li>
            <li>
              {season} season has {data.data.stats.totalRaces} races total. Best {data.data.stats.scoredRaces}{" "}
              finishes count.
            </li>
          </ul>
        </div>
      )}

      {!season && <div className="text-sm text-muted-foreground">No season selected.</div>}

      {season && (
        <Tabs value={view} onValueChange={(v) => setView(v as "summary" | "details")}>
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="details">Details</TabsTrigger>
            </TabsList>
            <div className="flex items-center gap-2">
              <Switch
                id="members-only"
                checked={membersOnly}
                onCheckedChange={(v) => setMembersOnly(Boolean(v))}
              />
              <Label htmlFor="members-only">Show members only</Label>
            </div>
          </div>

          <TabsContent value={view} className="space-y-6">
            {data.isLoading && <div>Loading…</div>}
            {data.data?.sections.map((s) => (
              <SectionCard key={s.header} title={s.header} bodyClassName="p-0">
                <DataTable rows={s.rows} />
              </SectionCard>
            ))}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
