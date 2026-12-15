import { useQuery } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

interface FiltersProps {
  season: string | null;
  setSeason: (s: string | null) => void;
  race?: string | null;
  setRace?: (r: string | null) => void;
  scoring?: string | null;
  setScoring?: (s: string | null) => void;
  raceSource?: "results" | "team-races" | "scheduled-races";
  showScoring?: boolean;
  seasons?: string[];
  /** Let the Race dropdown span two of the three columns (for long race names). */
  wideRace?: boolean;
}

export function SeasonRaceFilters({
  season,
  setSeason,
  race,
  setRace,
  scoring,
  setScoring,
  raceSource = "results",
  showScoring = false,
  seasons,
  wideRace = false,
}: FiltersProps) {
  const seasonsQuery = useQuery({
    queryKey: ["seasons"],
    queryFn: async () => (await api.get<string[]>("/lookups/seasons")).data,
    enabled: !seasons,
  });
  const seasonList = seasons ?? seasonsQuery.data ?? [];

  const raceEndpoint =
    raceSource === "team-races"
      ? "/lookups/team-races"
      : raceSource === "scheduled-races"
      ? "/lookups/scheduled-races"
      : "/lookups/races";

  const racesQuery = useQuery({
    queryKey: ["races", raceEndpoint, season],
    queryFn: async () => (await api.get<string[]>(raceEndpoint, { params: { season } })).data,
    enabled: Boolean(season) && setRace !== undefined,
  });

  // Scoring-report options for the selected race. Driven by which results
  // tables actually have rows for the race, so the dropdown only offers
  // reports that will render data. Passes `season` as well, since archive
  // seasons are keyed differently and live in separate tables.
  const scoringQuery = useQuery({
    queryKey: ["scoring-options", season, race],
    queryFn: async () =>
      (await api.get<string[]>("/lookups/scoring-options", { params: { season, race } })).data,
    enabled: Boolean(race) && showScoring && setScoring !== undefined,
  });

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <Label className="mb-1 block">Season</Label>
        <Select value={season ?? ""} onValueChange={(v) => setSeason(v || null)}>
          <SelectTrigger>
            <SelectValue placeholder="Choose a season..." />
          </SelectTrigger>
          <SelectContent>
            {seasonList.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {setRace && (
        <div className={wideRace ? "md:col-span-2" : undefined}>
          <Label className="mb-1 block">Race</Label>
          <Select
            value={race ?? ""}
            onValueChange={(v) => setRace(v || null)}
            disabled={!season}
          >
            <SelectTrigger>
              <SelectValue placeholder={season ? "Choose a race..." : "Pick a season first"} />
            </SelectTrigger>
            <SelectContent>
              {(racesQuery.data ?? []).map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {showScoring && setScoring && (
        <div>
          <Label className="mb-1 block">Scoring Report</Label>
          <Select
            value={scoring ?? ""}
            onValueChange={(v) => setScoring(v || null)}
            disabled={!race}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={race ? "Choose a scoring report..." : "Pick a race first"}
              />
            </SelectTrigger>
            <SelectContent>
              {(scoringQuery.data ?? []).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
