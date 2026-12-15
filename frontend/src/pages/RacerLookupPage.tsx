import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface LookupResponse {
  bestDiscipline: string | null;
  bestResult: { racekey: string; description: string } | null;
  similar: Array<Record<string, unknown>>;
  results: {
    all: Array<Record<string, unknown>>;
    slalom: Array<Record<string, unknown>>;
    giantSlalom: Array<Record<string, unknown>>;
    superG: Array<Record<string, unknown>>;
  };
}

const RACER_SEASONS = ["2025-2026", "2024-2025"];

export function RacerLookupPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  const racersQuery = useQuery({
    queryKey: ["racers", season],
    queryFn: async () => (await api.get<string[]>("/lookups/racers", { params: { season } })).data,
    enabled: Boolean(season),
  });

  const lookup = useQuery({
    queryKey: ["racer-lookup", season, name],
    queryFn: async () =>
      (await api.get<LookupResponse>("/racer/lookup", { params: { season, name } })).data,
    enabled: Boolean(season && name),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Racer Lookup"
        subtitle="Season summary, similar racers, and per-discipline results for any individual"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SeasonRaceFilters
          season={season}
          setSeason={(s) => {
            setSeason(s);
            setName(null);
          }}
          seasons={RACER_SEASONS}
        />
        <div>
          <Label className="mb-1 block">Racer Name</Label>
          <Select value={name ?? ""} onValueChange={(v) => setName(v || null)} disabled={!season}>
            <SelectTrigger>
              <SelectValue placeholder={season ? "Choose a racer..." : "Pick a season first"} />
            </SelectTrigger>
            <SelectContent>
              {(racersQuery.data ?? []).map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!name && <div className="text-sm text-muted-foreground">No racer selected.</div>}

      {name && lookup.isLoading && <div>Loading…</div>}

      {lookup.data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Result Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="text-xs text-muted-foreground">Best Result</div>
                <div className="font-medium text-sm">
                  {lookup.data.bestResult?.racekey ?? "—"}
                  {lookup.data.bestResult?.description && (
                    <span className="text-muted-foreground"> ({lookup.data.bestResult.description})</span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Best Discipline</div>
                <div className="font-medium text-sm">{lookup.data.bestDiscipline ?? "—"}</div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Similar Racers</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-2">
                Top 5 racers most similar based on average race points and finish position.
              </p>
              <DataTable rows={lookup.data.similar} />
            </CardContent>
          </Card>
        </div>
      )}

      {lookup.data && (
        <SectionCard title={`Race Results: ${season} Season`} bodyClassName="p-4">
          <Tabs defaultValue="all">
            <TabsList>
              <TabsTrigger value="all">All Results</TabsTrigger>
              <TabsTrigger value="sl">Slalom</TabsTrigger>
              <TabsTrigger value="gs">Giant Slalom</TabsTrigger>
              <TabsTrigger value="sg">Super-G</TabsTrigger>
            </TabsList>
            <TabsContent value="all">
              <DataTable
                rows={lookup.data.results.all}
                linkColumns={{ link: (v) => v }}
              />
            </TabsContent>
            <TabsContent value="sl">
              <DataTable rows={lookup.data.results.slalom} linkColumns={{ link: (v) => v }} />
            </TabsContent>
            <TabsContent value="gs">
              <DataTable rows={lookup.data.results.giantSlalom} linkColumns={{ link: (v) => v }} />
            </TabsContent>
            <TabsContent value="sg">
              <DataTable rows={lookup.data.results.superG} linkColumns={{ link: (v) => v }} />
            </TabsContent>
          </Tabs>
        </SectionCard>
      )}
    </div>
  );
}
