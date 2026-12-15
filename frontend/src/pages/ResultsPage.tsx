import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { Disclosure } from "@/components/Disclosure";
import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface Section {
  header: string;
  rows: Array<Record<string, unknown>>;
}

// A racer "started" if neither run shows DNS (DNF and DSQ still count).
// A racer "finished" if `total` is anything other than null / blank / DNF /
// DNS / DSQ. Times can be either "1:23.45" (multi-minute) or "59.27"
// (sub-minute, no leading minute prefix), so we don't try to regex-match them.
const DNX_RE = /^(DNF|DNS|DSQ)$/i;
function startsAndFinishes(rows: Array<Record<string, unknown>>) {
  let started = 0;
  let finished = 0;
  for (const r of rows) {
    const run1 = String(r.run1 ?? "");
    const run2 = String(r.run2 ?? "");
    if (run1 !== "DNS" && run2 !== "DNS") started += 1;
    const total = typeof r.total === "string" ? r.total.trim() : "";
    if (total.length > 0 && !DNX_RE.test(total)) finished += 1;
  }
  return { started, finished };
}

function StartFinishMeta({ rows }: { rows: Array<Record<string, unknown>> }) {
  const { started, finished } = startsAndFinishes(rows);
  return (
    <span>
      {started} started • {finished} finished
    </span>
  );
}

export function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const season = params.get("season");
  const race = params.get("race");
  const scoring = params.get("scoring");

  const setParam = (key: string, value: string | null) => {
    setParamsAtomic({ [key]: value });
  };

  const setParamsAtomic = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const byGender = useQuery({
    queryKey: ["results-by-gender", season, race],
    queryFn: async () =>
      (await api.get<{ sections: Section[] }>("/results/by-gender", { params: { season, race } })).data,
    enabled: Boolean(season && race && scoring === "Results by Gender"),
  });

  const byClass = useQuery({
    queryKey: ["results-by-class", season, race],
    queryFn: async () =>
      (await api.get<{ sections: Section[] }>("/results/by-class", { params: { season, race } })).data,
    enabled: Boolean(season && race && scoring === "Results by Class"),
  });

  const overall = useQuery({
    queryKey: ["results-overall", season, race],
    queryFn: async () =>
      (
        await api.get<{ archive: boolean; rows?: Array<Record<string, unknown>>; message?: string }>(
          "/results/overall",
          { params: { season, race } }
        )
      ).data,
    enabled: Boolean(season && race && scoring === "Overall Results"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Race Results (Individual)"
        subtitle="Race-by-race finish positions, world cup points, and race points"
      />

      <Disclosure title="Understand race points and world cup points">
        <div className="space-y-3">
          <p>
            <strong>Race Points</strong> — race points (also known as FIS points or USSA points) provide a
            time-based ranking computed as <code>((competitor's time / winner's time) − 1) × discipline factor</code>.
          </p>
          <p>
            <strong>World Cup Points</strong> — points awarded to the top 30 finishers per race (100, 80, 60,
            50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1).
          </p>
        </div>
      </Disclosure>

      <SeasonRaceFilters
        season={season}
        setSeason={(s) => setParamsAtomic({ season: s, race: null, scoring: null })}
        race={race}
        setRace={(r) => setParam("race", r)}
        scoring={scoring}
        setScoring={(s) => setParam("scoring", s)}
        showScoring
      />

      {!race && <div className="text-sm text-muted-foreground">No race selected.</div>}

      {race && scoring === "Results by Gender" && (
        <div className="space-y-6">
          {byGender.isLoading && <div>Loading…</div>}
          {byGender.data?.sections.map((s) => (
            <SectionCard
              key={s.header}
              title={s.header}
              meta={<StartFinishMeta rows={s.rows} />}
              bodyClassName="p-0"
            >
              <DataTable rows={s.rows} />
            </SectionCard>
          ))}
        </div>
      )}

      {race && scoring === "Results by Class" && (
        <div className="space-y-6">
          {byClass.isLoading && <div>Loading…</div>}
          {byClass.data?.sections.map((s) => (
            <SectionCard
              key={s.header}
              title={s.header}
              meta={<StartFinishMeta rows={s.rows} />}
              bodyClassName="p-0"
            >
              <DataTable rows={s.rows} />
            </SectionCard>
          ))}
        </div>
      )}

      {race && scoring === "Overall Results" && (
        <div className="space-y-3">
          {overall.isLoading && <div>Loading…</div>}
          {overall.data?.archive ? (
            <div className="text-sm">{overall.data.message}</div>
          ) : (
            <SectionCard
              title="Overall Results"
              meta={<StartFinishMeta rows={overall.data?.rows ?? []} />}
              bodyClassName="p-0"
            >
              <DataTable rows={overall.data?.rows ?? []} />
            </SectionCard>
          )}
        </div>
      )}

      {race && !scoring && (
        <div className="text-sm">
          Select a scoring report to see results from this race. Available options are overall results,
          results by gender, and results by class.
        </div>
      )}
    </div>
  );
}
