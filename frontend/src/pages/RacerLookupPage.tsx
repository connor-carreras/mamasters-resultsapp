import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Search, X } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types and constants
// ---------------------------------------------------------------------------
interface RacerOption {
  name: string;
  first_season: string;
  last_season: string;
  starts: number;
}

interface ApiRace {
  season: string;
  date: string | null;
  race: string;
  discipline: string;
  class: string | null;
  gender: string | null;
  gender_place: number | null;
  gender_field: number | null;
  class_place: number | null;
  class_field: number | null;
  overall_place: number | null;
  overall_field: number | null;
  race_points: number | null;
  run1: string | null;
  run2: string | null;
  total: string | null;
  dnf: boolean;
  is_modern: boolean;
}

const DISCIPLINES = ["Slalom", "Giant Slalom", "Super-G"] as const;
type Discipline = (typeof DISCIPLINES)[number];

// Chart colors, matching the app tokens (--primary red, --navy, --navy-light).
const COLOR = { red: "#da2537", navy: "#0e2043", navyLight: "#5b7cb9", muted: "#5d6270", border: "#e5e7eb" };
const DISC_COLOR: Record<Discipline, string> = {
  Slalom: COLOR.red,
  "Giant Slalom": COLOR.navy,
  "Super-G": COLOR.navyLight,
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PAGE_SIZE = 10;
const POINTS_NOTE =
  "Race points are a normalized comparison across races: lower is better. They're available from the 2024-25 season on.";

const placeText = (p: number | null, f: number | null) => (p == null ? "" : f ? `${p} (${f})` : String(p));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round2 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
const shortSeason = (s: string) => (s.length === 9 ? `${s.slice(2, 4)}-${s.slice(7, 9)}` : s);
const fullDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};

/** Every season from the first to the last given, so gaps show as gaps. */
function seasonSpine(seasons: string[]): string[] {
  const starts = seasons.map((s) => Number(s.slice(0, 4))).filter((n) => !Number.isNaN(n));
  if (starts.length === 0) return [];
  const out: string[] = [];
  for (let y = Math.min(...starts); y <= Math.max(...starts); y++) out.push(`${y}-${y + 1}`);
  return out;
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export function RacerLookupPage() {
  // The chosen racer lives in the URL (?name=), so a refresh or a shared link
  // reopens the same racer.
  const [params, setParams] = useSearchParams();
  const racer = params.get("name") ?? "";
  const setRacer = (name: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (name) next.set("name", name);
        else next.delete("name");
        return next;
      },
      { replace: true }
    );

  const racersQuery = useQuery({
    queryKey: ["racer-list"],
    queryFn: async () => (await api.get<RacerOption[]>("/racer/list")).data,
    staleTime: 5 * 60 * 1000,
  });

  const racesQuery = useQuery({
    queryKey: ["racer-races", racer],
    queryFn: async () => (await api.get<ApiRace[]>("/racer/races", { params: { name: racer } })).data,
    enabled: racer !== "",
  });
  const rows = racesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Racer Lookup"
        subtitle="Season summary, trends, and per-discipline results for any individual"
      />

      <RacerPicker
        racers={racersQuery.data ?? []}
        loading={racersQuery.isPending}
        error={racersQuery.isError}
        value={racer}
        onChange={setRacer}
      />

      {racer === "" ? (
        <div className="text-sm text-muted-foreground">
          Search for a racer, or open the list, to see every race they've run with Mid-Atlantic Masters since
          2017-18.
        </div>
      ) : racesQuery.isError ? (
        <div className="text-sm text-destructive">Couldn't load results for this racer.</div>
      ) : racesQuery.isPending ? (
        <div className="text-sm text-muted-foreground">Loading results…</div>
      ) : rows.length === 0 ? (
        <div className="text-sm text-muted-foreground">No results found for {racer}.</div>
      ) : (
        <>
          <Summary racer={racer} rows={rows} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <PointsBySeasonChart rows={rows} />
            <StartsChart rows={rows} />
          </div>
          <PointsByRaceChart rows={rows} />
          <ResultsTable rows={rows} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Racer search + dropdown
// ---------------------------------------------------------------------------
function RacerPicker({
  racers,
  loading,
  error,
  value,
  onChange,
}: {
  racers: RacerOption[];
  loading: boolean;
  error: boolean;
  value: string;
  onChange: (v: string) => void;
}) {
  // A combobox: click (or the chevron) to browse every racer A–Z, or type to
  // filter. Arrow keys move, Enter picks, Escape closes. The chosen racer's
  // name shows in the box; focusing it selects the text so typing replaces it.
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Match "Last, First" or "First Last", case-insensitively, on every word typed.
  const matches = useMemo(() => {
    const words = (draft === value ? "" : draft).toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (words.length === 0) return racers;
    return racers.filter((r) => {
      const hay = r.name.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [draft, racers, value]);

  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    const i = draft === value ? matches.findIndex((r) => r.name === value) : 0;
    setActive(Math.max(0, i));
  }, [draft, open, matches, value]);
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (name: string) => {
    onChange(name);
    setDraft(name);
    setOpen(false);
    inputRef.current?.blur();
  };
  const disabled = loading || error;

  return (
    <div>
      <label className="mb-1 block text-sm font-medium" htmlFor="racer-search">
        Racer
      </label>
      <div className="relative w-full md:max-w-md">
        <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-background pl-3 pr-1 shadow-sm focus-within:ring-1 focus-within:ring-ring">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            id="racer-search"
            role="combobox"
            aria-expanded={open}
            aria-controls="racer-options"
            aria-autocomplete="list"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder={loading ? "Loading racers…" : error ? "Couldn't load racers" : "Search or choose a racer…"}
            disabled={disabled}
            value={draft}
            autoComplete="off"
            onChange={(e) => {
              setDraft(e.target.value);
              setOpen(true);
            }}
            onClick={() => setOpen(true)}
            onFocus={(e) => {
              e.currentTarget.select();
              setOpen(true);
            }}
            onBlur={() =>
              setTimeout(() => {
                setOpen(false);
                setDraft(value); // abandoned edit: put the chosen name back
              }, 150)
            }
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                if (!open) setOpen(true);
                else setActive((a) => Math.min(a + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && open && matches[active]) {
                e.preventDefault();
                choose(matches[active].name);
              } else if (e.key === "Escape") {
                setOpen(false);
                setDraft(value);
              }
            }}
          />
          {value && !disabled && (
            <button
              type="button"
              aria-label="Clear racer"
              className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange("");
                setDraft("");
              }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            aria-label={open ? "Close racer list" : "Open racer list"}
            disabled={disabled}
            className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (open) setOpen(false);
              else {
                setOpen(true);
                inputRef.current?.focus();
              }
            }}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        </div>
        {open && !disabled && (
          <div
            id="racer-options"
            ref={listRef}
            role="listbox"
            className="absolute left-0 right-0 z-20 mt-1 max-h-80 overflow-y-auto rounded-md border bg-popover py-1 shadow-md"
          >
            {matches.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">No racers match "{draft}".</div>
            ) : (
              matches.map((r, i) => (
                <button
                  key={r.name}
                  data-idx={i}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={cn(
                    "block w-full px-3 py-2 text-left text-sm",
                    i === active ? "bg-accent" : r.name === value ? "bg-muted/60" : ""
                  )}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(r.name)}
                >
                  {r.name}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Racer heading + overall statistics
// ---------------------------------------------------------------------------
function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border px-4 py-3">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold text-navy">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Summary({ racer, rows }: { racer: string; rows: ApiRace[] }) {
  const s = useMemo(() => {
    const seasons = [...new Set(rows.map((r) => r.season))].sort();
    const finishes = rows.filter((r) => !r.dnf);
    const wins = finishes.filter((r) => r.gender_place === 1).length;
    const podiums = finishes.filter((r) => r.gender_place != null && r.gender_place <= 3).length;
    // Best finish: lowest gender place, ties broken by the bigger field.
    const best = finishes
      .filter((r) => r.gender_place != null)
      .sort((a, b) => a.gender_place! - b.gender_place! || (b.gender_field ?? 0) - (a.gender_field ?? 0))[0];
    // Best discipline: lowest average race points (same rule as the old page).
    const bestDisc = DISCIPLINES.map((d) => ({
      d,
      avg: avg(finishes.filter((r) => r.discipline === d && r.race_points != null).map((r) => r.race_points!)),
    }))
      .filter((x): x is { d: Discipline; avg: number } => x.avg != null)
      .sort((a, b) => a.avg - b.avg)[0];
    return { seasons, finishes: finishes.length, wins, podiums, best, bestDisc, latest: rows[0] };
  }, [rows]);

  const g = s.latest.gender;
  const gender = g === "F" ? "Women" : g === "M" ? "Men" : g;
  return (
    <>
      <header className="space-y-1">
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground leading-tight">{racer}</h2>
        <p className="text-base text-foreground/70">
          {gender} · Class {s.latest.class} (latest)
        </p>
      </header>
      <SectionCard title="Overall statistics" titleAlign="left">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <Stat
            label="Seasons raced"
            value={s.seasons.length}
            sub={s.seasons.length > 1 ? `${s.seasons[0]} – ${s.seasons[s.seasons.length - 1]}` : s.seasons[0]}
          />
          <Stat label="Starts" value={rows.length} sub={`${s.finishes} finished`} />
          <Stat label="Wins" value={s.wins} sub="1st in gender" />
          <Stat label="Podiums" value={s.podiums} sub="Top 3 in gender" />
          <Stat
            label="Best finish"
            value={s.best ? placeText(s.best.gender_place, s.best.gender_field) : "—"}
            sub={s.best ? s.best.race : undefined}
          />
          <Stat
            label="Best discipline"
            value={s.bestDisc ? s.bestDisc.d : "—"}
            sub={s.bestDisc ? `Avg. ${s.bestDisc.avg.toFixed(2)} race points` : "No race points yet"}
          />
        </div>
      </SectionCard>
    </>
  );
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------
const axisTick = { fontSize: 11, fill: COLOR.muted };

function ChartNote({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground mb-2">{children}</p>;
}
function NoPoints() {
  return (
    <div className="py-6 text-center text-sm text-muted-foreground">
      No race points for this racer yet. Race points start with the 2024-25 season.
    </div>
  );
}

function PointsBySeasonChart({ rows }: { rows: ApiRace[] }) {
  const pointed = useMemo(() => rows.filter((r) => r.race_points != null && !r.dnf), [rows]);
  const data = useMemo(
    () =>
      seasonSpine(pointed.map((r) => r.season)).map((season) => {
        const inSeason = pointed.filter((r) => r.season === season);
        const point: Record<string, string | number | null> = {
          season: shortSeason(season),
          All: round2(avg(inSeason.map((r) => r.race_points!))),
        };
        for (const d of DISCIPLINES)
          point[d] = round2(avg(inSeason.filter((r) => r.discipline === d).map((r) => r.race_points!)));
        return point;
      }),
    [pointed]
  );
  return (
    <SectionCard title="Average race points by season" titleAlign="left">
      <ChartNote>{POINTS_NOTE}</ChartNote>
      {pointed.length === 0 ? (
        <NoPoints />
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={COLOR.border} vertical={false} />
            <XAxis dataKey="season" tick={axisTick} padding={{ left: 28, right: 28 }} />
            <YAxis tick={axisTick} domain={[0, "auto"]} />
            <Tooltip formatter={(v) => (v == null ? "—" : Number(v).toFixed(2))} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="All" stroke={COLOR.muted} strokeDasharray="5 4" strokeWidth={2} dot={{ r: 3 }} />
            {DISCIPLINES.map((d) => (
              <Line key={d} type="monotone" dataKey={d} stroke={DISC_COLOR[d]} strokeWidth={2} dot={{ r: 3 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
    </SectionCard>
  );
}

function StartsChart({ rows }: { rows: ApiRace[] }) {
  const data = useMemo(
    () =>
      seasonSpine(rows.map((r) => r.season)).map((season) => {
        const point: Record<string, string | number> = { season: shortSeason(season) };
        for (const d of DISCIPLINES) point[d] = rows.filter((r) => r.season === season && r.discipline === d).length;
        return point;
      }),
    [rows]
  );
  return (
    <SectionCard title="Starts per season" titleAlign="left">
      <ChartNote>Races entered each season, by discipline (including DNFs).</ChartNote>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid stroke={COLOR.border} vertical={false} />
          <XAxis dataKey="season" tick={axisTick} />
          <YAxis allowDecimals={false} tick={axisTick} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {DISCIPLINES.map((d) => (
            <Bar key={d} dataKey={d} stackId="starts" fill={DISC_COLOR[d]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </SectionCard>
  );
}

function PointsByRaceChart({ rows }: { rows: ApiRace[] }) {
  // The x axis is a timeline of race dates: one evenly spaced slot per date with
  // race points, oldest on the left. Seasons are shaded alternately and labelled
  // once each. Two races on one day share a slot.
  const { dates, series, bands } = useMemo(() => {
    const pointed = rows.filter((r) => r.race_points != null && !r.dnf && r.date);
    const dates = [...new Set(pointed.map((r) => r.date!))].sort();
    const slot = new Map(dates.map((d, i) => [d, i]));
    const series = DISCIPLINES.map((d) => ({
      d,
      points: pointed
        .filter((r) => r.discipline === d)
        .map((r) => ({ x: slot.get(r.date!)!, pts: r.race_points!, race: r.race, date: r.date! })),
    }));
    const seasonOf = new Map(pointed.map((r) => [r.date!, r.season]));
    const bands: Array<{ season: string; from: number; to: number }> = [];
    dates.forEach((d, i) => {
      const season = seasonOf.get(d) ?? "";
      const last = bands[bands.length - 1];
      if (last && last.season === season) last.to = i;
      else bands.push({ season, from: i, to: i });
    });
    return { dates, series, bands };
  }, [rows]);

  return (
    <SectionCard title="Race points, race by race" titleAlign="left">
      <ChartNote>{POINTS_NOTE}</ChartNote>
      {dates.length === 0 ? (
        <NoPoints />
      ) : (
        <ResponsiveContainer width="100%" height={270}>
          <ScatterChart margin={{ top: 8, right: 16, bottom: 4, left: -12 }}>
            {bands.map((b, k) => (
              <ReferenceArea
                key={`${b.season}-${b.from}`}
                x1={b.from - 0.5}
                x2={b.to + 0.5}
                fill={k % 2 === 0 ? COLOR.navyLight : "#ffffff"}
                fillOpacity={k % 2 === 0 ? 0.1 : 0}
                stroke="none"
                ifOverflow="extendDomain"
              />
            ))}
            <CartesianGrid stroke={COLOR.border} vertical={false} />
            <XAxis
              dataKey="x"
              type="number"
              domain={[-0.5, dates.length - 0.5]}
              ticks={bands.map((b) => (b.from + b.to) / 2)}
              interval={0}
              tickFormatter={(c: number) => bands.find((b) => (b.from + b.to) / 2 === c)?.season ?? ""}
              tick={{ fontSize: 12, fill: "#1a1a1a", fontWeight: 600 }}
              tickLine={false}
              tickMargin={6}
              height={36}
            />
            <YAxis dataKey="pts" type="number" tick={axisTick} domain={[0, "auto"]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const p =
                  active && payload && payload[0]
                    ? (payload[0].payload as { race: string; date: string; pts: number })
                    : null;
                if (!p) return null;
                return (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                    <div className="font-semibold">{p.race}</div>
                    <div className="text-muted-foreground">
                      {fullDate(p.date)} · {p.pts.toFixed(2)} race points
                    </div>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map((s) => (
              <Scatter key={s.d} name={s.d} data={s.points} fill={DISC_COLOR[s.d]} />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Race results — same columns as the previous Racer Lookup page
// ---------------------------------------------------------------------------
type Tab = "All" | Discipline;

const timeSecs = (t: string | null): number | null => {
  const m = (t ?? "").match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
};

interface Col {
  key: string;
  numeric?: boolean;
  text: (r: ApiRace) => string;
  sort?: (r: ApiRace) => number | string | null;
}

const COLS: Col[] = [
  { key: "racekey", text: (r) => r.race, sort: (r) => r.date ?? "" },
  { key: "class", text: (r) => r.class ?? "", sort: (r) => Number(r.class) || (r.class ?? "") },
  { key: "gender", text: (r) => r.gender ?? "" },
  { key: "race_rank_overall", numeric: true, text: (r) => placeText(r.overall_place, r.overall_field), sort: (r) => r.overall_place },
  { key: "race_rank_by_gender", numeric: true, text: (r) => placeText(r.gender_place, r.gender_field), sort: (r) => r.gender_place },
  {
    key: "race_rank_by_gender_class",
    numeric: true,
    text: (r) => (r.dnf ? "" : placeText(r.class_place, r.class_field)),
    sort: (r) => (r.dnf ? null : r.class_place),
  },
  {
    key: "race_points_by_gender",
    numeric: true,
    text: (r) => (r.race_points == null || r.dnf ? "" : r.race_points.toFixed(2)),
    sort: (r) => (r.dnf ? null : r.race_points),
  },
  { key: "run1", numeric: true, text: (r) => r.run1 ?? "", sort: (r) => timeSecs(r.run1) },
  { key: "run2", numeric: true, text: (r) => r.run2 ?? "", sort: (r) => timeSecs(r.run2) },
  { key: "total", numeric: true, text: (r) => (r.dnf ? "DNF" : r.total ?? ""), sort: (r) => (r.dnf ? null : timeSecs(r.total)) },
];

function ResultsTable({ rows }: { rows: ApiRace[] }) {
  const [tab, setTab] = useState<Tab>("All");
  const [season, setSeason] = useState("All");
  // Header click cycles asc → desc → cleared (newest first), like the app's tables.
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const seasons = useMemo(() => [...new Set(rows.map((r) => r.season))].sort().reverse(), [rows]);

  // A new racer starts from a clean slate.
  useEffect(() => {
    setTab("All");
    setSeason("All");
    setSort(null);
  }, [rows]);

  const shown = useMemo(() => {
    const filtered = rows.filter(
      (r) => (tab === "All" || r.discipline === tab) && (season === "All" || r.season === season)
    );
    if (!sort) return filtered;
    const col = COLS.find((c) => c.key === sort.key)!;
    const val = col.sort ?? col.text;
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const na = va == null || va === "";
      const nb = vb == null || vb === "";
      if (na && nb) return 0;
      if (na) return 1; // blanks last either way
      if (nb) return -1;
      if (typeof va === "number" && typeof vb === "number") return sort.dir * (va - vb);
      return sort.dir * String(va).localeCompare(String(vb), undefined, { numeric: true });
    });
  }, [rows, tab, season, sort]);

  // 10 races per page; any change to the filters or sort goes back to page 1.
  useEffect(() => setPage(0), [rows, tab, season, sort]);
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const pageRows = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const onHeader = (key: string) =>
    setSort((prev) => (!prev || prev.key !== key ? { key, dir: 1 } : prev.dir === 1 ? { key, dir: -1 } : null));
  const raceLink = (r: ApiRace) =>
    `/results?season=${encodeURIComponent(r.season)}&race=${encodeURIComponent(r.race)}&scoring=None`;

  return (
    <SectionCard title="Race results" meta={`${shown.length} of ${rows.length} races`}>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {(["All", ...DISCIPLINES] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-medium transition-colors",
                tab === t ? "bg-background text-navy shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "All" ? "All Results" : t}
            </button>
          ))}
        </div>
        <select
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          aria-label="Season"
          className="h-8 w-32 rounded-md border border-input bg-background px-2 text-xs shadow-sm"
        >
          <option value="All">All seasons</option>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {shown.length === 0 ? (
        <div className="py-6 text-center text-sm text-muted-foreground">No races for that selection.</div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {COLS.map((c) => {
                    const active = sort?.key === c.key;
                    const Icon = !active ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={c.key}
                        onClick={() => onHeader(c.key)}
                        className={cn(
                          "px-3 pt-0 pb-2 font-bold text-foreground whitespace-nowrap select-none cursor-pointer hover:text-link",
                          c.numeric ? "text-right" : "text-left"
                        )}
                      >
                        <span className={cn("inline-flex items-center gap-1", c.numeric && "flex-row-reverse")}>
                          {c.key}
                          <Icon className={cn("h-3 w-3", !active && "opacity-30")} />
                        </span>
                      </th>
                    );
                  })}
                  <th className="px-3 pt-0 pb-2 font-bold text-foreground text-left whitespace-nowrap">link</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, i) => (
                  <tr
                    key={`${r.season}-${r.race}-${i}`}
                    className="border-b border-border/60 odd:bg-muted/40 transition-colors hover:!bg-accent"
                  >
                    {COLS.map((c) => (
                      <td
                        key={c.key}
                        className={cn(
                          "px-3 py-2 whitespace-nowrap tabular-nums",
                          c.numeric ? "text-right" : "text-left",
                          c.key === "total" && r.dnf && "font-semibold text-destructive"
                        )}
                      >
                        {c.text(r)}
                      </td>
                    ))}
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Link to={raceLink(r)} className="text-link hover:underline">
                        View Results
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-sm text-muted-foreground">
              <span>
                Showing {page * PAGE_SIZE + 1}–{Math.min(shown.length, (page + 1) * PAGE_SIZE)} of {shown.length}
              </span>
              <div className="flex items-center gap-2">
                <PagerButton disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </PagerButton>
                <span className="text-foreground">
                  Page {page + 1} of {pageCount}
                </span>
                <PagerButton disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>
                  Next
                </PagerButton>
              </div>
            </div>
          )}
        </>
      )}
    </SectionCard>
  );
}

function PagerButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border bg-background px-3 py-1 text-sm font-medium text-navy hover:bg-muted disabled:cursor-default disabled:text-muted-foreground/50 disabled:hover:bg-background"
    >
      {children}
    </button>
  );
}
