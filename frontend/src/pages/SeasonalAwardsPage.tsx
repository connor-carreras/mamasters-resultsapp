import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface AwardGroup {
  award: string;
  description: string | null;
  first_year: string | null;
  winners: Array<{ season: string; winner_name: string }>;
}

// Radix Select can't hold an empty-string value, so "All" is a sentinel that
// maps back to "no filter". Award is required (null = not chosen yet, ALL is a
// valid choice); season is optional (null = all seasons).
const ALL = "__all__";

export function SeasonalAwardsPage() {
  const [award, setAward] = useState<string | null>(null);
  const [season, setSeason] = useState<string | null>(null);

  const options = useQuery({
    queryKey: ["award-options"],
    queryFn: async () =>
      (await api.get<{ awards: string[]; seasons: string[] }>("/awards/options")).data,
  });

  const hasFilter = award !== null;
  const awardParam = award && award !== ALL ? award : undefined;
  const data = useQuery({
    queryKey: ["awards", award, season],
    queryFn: async () =>
      (
        await api.get<AwardGroup[]>("/awards", {
          params: { award: awardParam, season: season ?? undefined },
        })
      ).data,
    enabled: hasFilter,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Seasonal Awards"
        subtitle="Iron Man, Most Improved, and Team Champion winners"
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <Label className="mb-1 block">Award</Label>
          <Select value={award ?? ""} onValueChange={(v) => setAward(v || null)}>
            <SelectTrigger>
              <SelectValue placeholder="Choose an award..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All awards</SelectItem>
              {(options.data?.awards ?? []).map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1 block">Season (optional)</Label>
          <Select value={season ?? ""} onValueChange={(v) => setSeason(v === ALL ? null : v)}>
            <SelectTrigger>
              <SelectValue placeholder="All seasons" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All seasons</SelectItem>
              {(options.data?.seasons ?? []).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!hasFilter && (
        <div className="text-sm text-muted-foreground">Choose an award, or All awards, to see winners.</div>
      )}
      {hasFilter && data.isLoading && <div>Loading…</div>}
      {hasFilter && data.isError && (
        <div className="text-sm text-destructive">Couldn't load awards.</div>
      )}
      {hasFilter && data.data?.length === 0 && (
        <div className="text-sm text-muted-foreground">No winners recorded for that selection.</div>
      )}

      {hasFilter &&
        data.data?.map((g) => {
          const rows = bySeason(g.winners);
          const multi = rows.some((r) => r.names.length > 1);
          return (
            <SectionCard
              key={g.award}
              title={g.award}
              meta={g.first_year ? `Awarded since ${g.first_year}` : undefined}
            >
              <div className="space-y-4">
                {g.description && (
                  <p className="text-sm leading-relaxed text-muted-foreground">{g.description}</p>
                )}
                <div className="overflow-x-auto rounded-md border md:max-w-xl">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        {!season && <th className="px-3 py-2 text-left w-28">Season</th>}
                        <th className="px-3 py-2 text-left">{multi ? "Winners" : "Winner"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.season} className="border-t">
                          {!season && <td className="px-3 py-1.5 tabular-nums">{r.season}</td>}
                          <td className="px-3 py-1.5">{r.names.join(", ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          );
        })}
    </div>
  );
}

/** One row per season, names in the server's order (alphabetical). Most
 *  Improved has two winners a season; they share a row, comma-separated. */
function bySeason(winners: AwardGroup["winners"]): Array<{ season: string; names: string[] }> {
  const out: Array<{ season: string; names: string[] }> = [];
  for (const w of winners) {
    const last = out[out.length - 1];
    if (last && last.season === w.season) last.names.push(w.winner_name);
    else out.push({ season: w.season, names: [w.winner_name] });
  }
  return out;
}
