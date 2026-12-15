import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { api } from "@/lib/api";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

type Row = Record<string, unknown>;
type SortDir = "asc" | "desc";
interface Sort {
  column: string;
  dir: SortDir;
}

export function UpdateSchedulePage() {
  const qc = useQueryClient();
  const [season, setSeason] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [originals, setOriginals] = useState<Row[] | null>(null);
  const [newRows, setNewRows] = useState<Row[]>([]);
  const [deletedIdx, setDeletedIdx] = useState<Set<number>>(new Set());
  const [sort, setSort] = useState<Sort | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dropdown options: every season currently in the schedule, plus one beyond
  // the max so a new season can be bootstrapped before any of its rows exist.
  // Seasons here are "YYYY-YYYY"; if that format ever changes the +1 option
  // silently drops out and only existing seasons show — easier to spot than a
  // wrong label.
  const seasonsQuery = useQuery({
    queryKey: ["seasons"],
    queryFn: async () => (await api.get<string[]>("/lookups/seasons")).data,
  });
  const existingSeasons = seasonsQuery.data ?? [];
  const maxSeason = existingSeasons[0]; // endpoint sorts desc
  const nextSeason = (() => {
    const m = maxSeason?.match(/^(\d{4})-(\d{4})$/);
    return m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : undefined;
  })();
  const seasons = nextSeason ? [nextSeason, ...existingSeasons] : existingSeasons;

  const data = useQuery({
    queryKey: ["admin-schedule", season],
    queryFn: async () =>
      (
        await api.get<{ columns: string[]; columnTypes?: Record<string, string>; rows: Row[] }>(
          "/admin/schedule",
          { params: { season } }
        )
      ).data,
    enabled: Boolean(season),
  });

  useEffect(() => {
    if (data.data) {
      setRows(data.data.rows.map((r) => ({ ...r })));
      setOriginals(data.data.rows.map((r) => ({ ...r })));
      setNewRows([]);
      setDeletedIdx(new Set());
      setMessage(null);
      setError(null);
    }
  }, [data.data]);

  // Prefer the column list returned by the API (always includes every column on the
  // schedule table). Fall back to the first row's keys for older API responses.
  const cols: string[] =
    data.data?.columns ??
    (rows?.[0] ? Object.keys(rows[0]) : originals?.[0] ? Object.keys(originals[0]) : []);
  const columnTypes = data.data?.columnTypes ?? {};
  const isBoolean = (col: string) => (columnTypes[col] ?? "").toUpperCase().includes("BOOL");

  // Display order: indices into `rows` reflecting the active sort. Clicking a
  // header cycles asc → desc → cleared (back to insertion order).
  const sortedIndices = useMemo(() => {
    if (!rows) return [];
    const indices = rows.map((_, i) => i);
    if (!sort) return indices;
    const { column, dir } = sort;
    const mult = dir === "asc" ? 1 : -1;
    return indices.sort((a, b) => mult * compareCells(rows[a][column], rows[b][column]));
  }, [rows, sort]);

  const onHeaderClick = (col: string) => {
    setSort((prev) => {
      if (!prev || prev.column !== col) return { column: col, dir: "asc" };
      if (prev.dir === "asc") return { column: col, dir: "desc" };
      return null;
    });
  };

  // A row is "modified" when any cell differs from the server-fetched original.
  // Modified rows are highlighted until submit.
  const isRowModified = (i: number): boolean => {
    if (!rows || !originals) return false;
    const r = rows[i];
    const orig = originals[i];
    if (!r || !orig) return false;
    for (const k of Object.keys(r)) {
      if (String(r[k] ?? "") !== String(orig[k] ?? "")) return true;
    }
    return false;
  };

  // Wider defaults for columns whose values don't fit at typical text sizes.
  // Horizontal scroll on the table is preferable to cramped cells.
  const inputWidthClass = (col: string): string => {
    if (col === "racename") return "min-w-[22rem]";
    if (col === "racedate") return "min-w-[10rem]";
    if (col === "season" || col === "counting_season") return "min-w-[10rem]";
    return "";
  };

  // Coerce any DB value (true/false/"true"/"false"/null/"") into a checkbox bool.
  const truthy = (v: unknown): boolean => {
    if (v === null || v === undefined || v === "") return false;
    if (typeof v === "boolean") return v;
    const s = String(v).trim().toLowerCase();
    return s !== "" && s !== "false" && s !== "0" && s !== "null";
  };

  const editCell = (i: number, k: string, v: unknown) => {
    if (!rows) return;
    const next = [...rows];
    next[i] = { ...next[i], [k]: v };
    setRows(next);
  };

  const editNewCell = (i: number, k: string, v: unknown) => {
    const next = [...newRows];
    next[i] = { ...next[i], [k]: v };
    setNewRows(next);
  };

  const submit = async () => {
    if (!rows || !originals) return;
    const changes: Array<{
      type: "insert" | "update" | "delete";
      original?: Row;
      values?: Row;
    }> = [];

    rows.forEach((r, i) => {
      if (deletedIdx.has(i)) {
        changes.push({ type: "delete", original: originals[i] });
        return;
      }
      const orig = originals[i];
      const diff: Row = {};
      let anyDiff = false;
      for (const k of Object.keys(r)) {
        if (String(r[k] ?? "") !== String(orig[k] ?? "")) {
          diff[k] = r[k];
          anyDiff = true;
        }
      }
      if (anyDiff) changes.push({ type: "update", original: orig, values: diff });
    });

    newRows.forEach((r) => {
      if (Object.values(r).some((v) => v !== "" && v !== undefined && v !== null)) {
        changes.push({ type: "insert", values: r });
      }
    });

    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const r = await api.post<{ statements: string[] }>("/admin/schedule", { changes });
      setMessage(`Applied ${r.data.statements.length} change(s).`);
      qc.invalidateQueries({ queryKey: ["admin-schedule", season] });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } }; message?: string };
      setError(e.response?.data?.error ?? e.message ?? "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Update Season Schedule" />
      <p className="text-sm text-muted-foreground">
        Add, remove, or change races. Edits should be made on or before the date of the race.
      </p>

      <div>
        <Label className="mb-1 block">Season</Label>
        <Select value={season ?? ""} onValueChange={(v) => setSeason(v || null)}>
          <SelectTrigger className="md:w-64">
            <SelectValue placeholder="Choose a season..." />
          </SelectTrigger>
          <SelectContent>
            {seasons.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {season && rows && (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-2 py-1 w-8">×</th>
                  {cols.map((c) => {
                    const active = sort?.column === c;
                    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={c}
                        onClick={() => onHeaderClick(c)}
                        className="px-2 py-1 text-left select-none cursor-pointer hover:bg-muted"
                      >
                        <span className="inline-flex items-center gap-1">
                          {c}
                          <Icon className={cn("h-3 w-3", !active && "opacity-30")} />
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedIndices.map((i) => {
                  const r = rows[i];
                  return (
                    <tr
                      key={i}
                      className={`border-t ${
                        deletedIdx.has(i)
                          ? "bg-destructive/15 text-destructive line-through"
                          : isRowModified(i)
                          ? "bg-yellow-100"
                          : ""
                      }`}
                    >
                      <td className="px-2 py-1 align-top">
                        <input
                          type="checkbox"
                          checked={deletedIdx.has(i)}
                          onChange={(e) => {
                            const next = new Set(deletedIdx);
                            if (e.target.checked) next.add(i);
                            else next.delete(i);
                            setDeletedIdx(next);
                          }}
                        />
                      </td>
                      {cols.map((c) => (
                        <td key={c} className="px-1 py-1 align-top">
                          {isBoolean(c) ? (
                            <div className="flex items-center justify-center h-7">
                              <input
                                type="checkbox"
                                checked={truthy(r[c])}
                                onChange={(e) => editCell(i, c, e.target.checked ? "true" : "")}
                                disabled={deletedIdx.has(i)}
                              />
                            </div>
                          ) : c === "racename" ? (
                            <AutoTextarea
                              className={inputWidthClass(c)}
                              value={String(r[c] ?? "")}
                              onChange={(v) => editCell(i, c, v)}
                              disabled={deletedIdx.has(i)}
                            />
                          ) : (
                            <Input
                              className={`h-7 text-xs ${inputWidthClass(c)}`}
                              value={String(r[c] ?? "")}
                              onChange={(e) => editCell(i, c, e.target.value)}
                              disabled={deletedIdx.has(i)}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {newRows.map((r, i) => (
                  <tr key={`new-${i}`} className="border-t bg-green-50">
                    <td className="px-2 py-1 text-green-700 align-top">+</td>
                    {cols.map((c) => (
                      <td key={c} className="px-1 py-1 align-top">
                        {isBoolean(c) ? (
                          <div className="flex items-center justify-center h-7">
                            <input
                              type="checkbox"
                              checked={truthy(r[c])}
                              onChange={(e) => editNewCell(i, c, e.target.checked ? "true" : "")}
                            />
                          </div>
                        ) : c === "racename" ? (
                          <AutoTextarea
                            className={inputWidthClass(c)}
                            value={String(r[c] ?? "")}
                            onChange={(v) => editNewCell(i, c, v)}
                          />
                        ) : (
                          <Input
                            className={`h-7 text-xs ${inputWidthClass(c)}`}
                            value={String(r[c] ?? "")}
                            onChange={(e) => editNewCell(i, c, e.target.value)}
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setNewRows([...newRows, Object.fromEntries(cols.map((c) => [c, ""]))])}
            >
              + Add row
            </Button>
            <Button onClick={submit} disabled={busy}>
              {busy ? "Submitting…" : "Submit Changes"}
            </Button>
          </div>
          {message && <div className="text-sm text-green-700">{message}</div>}
          {error && <div className="text-sm text-destructive">{error}</div>}
        </div>
      )}
    </div>
  );
}

// Textarea that grows vertically to fit its content. Used for the `racename`
// column, where long names need to be readable at a glance instead of clipped.
function AutoTextarea({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      rows={1}
      className={cn(
        "w-full resize-none rounded-md border border-input bg-transparent px-2 py-1 text-xs shadow-sm leading-relaxed",
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    />
  );
}

function compareCells(a: unknown, b: unknown): number {
  // Empty / null sort last regardless of direction
  const aNil = a === null || a === undefined || a === "";
  const bNil = b === null || b === undefined || b === "";
  if (aNil && bNil) return 0;
  if (aNil) return 1;
  if (bNil) return -1;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  const an = Number(a);
  const bn = Number(b);
  if (!Number.isNaN(an) && !Number.isNaN(bn)) return an - bn;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}
