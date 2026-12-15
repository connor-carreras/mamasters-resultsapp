import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface DataTableProps {
  rows: Array<Record<string, unknown>>;
  columns?: string[];
  className?: string;
  emptyMessage?: string;
  /** Render a cell as a link if the column matches and the value is a non-empty string. */
  linkColumns?: Record<string, (value: string, row: Record<string, unknown>) => string>;
}

type SortDir = "asc" | "desc";
interface Sort {
  column: string;
  dir: SortDir;
}

export function DataTable({
  rows,
  columns,
  className,
  emptyMessage = "No data.",
  linkColumns = {},
}: DataTableProps) {
  const [sort, setSort] = useState<Sort | null>(null);

  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);

  // Right-align numeric columns: peek at the first non-empty value in each column.
  const numericCols = useMemo(() => {
    const out = new Set<string>();
    for (const c of cols) {
      for (const row of rows) {
        const v = row[c];
        if (v === null || v === undefined || v === "") continue;
        if (typeof v === "number" || toNumeric(v) !== null || toRaceTime(v) !== null) out.add(c);
        break;
      }
    }
    return out;
  }, [rows, cols]);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const { column, dir } = sort;
    const mult = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => mult * compareValues(a[column], b[column]));
  }, [rows, sort]);

  if (!rows || rows.length === 0) {
    return <div className="text-sm text-muted-foreground py-3">{emptyMessage}</div>;
  }

  const onHeaderClick = (col: string) => {
    setSort((prev) => {
      if (!prev || prev.column !== col) return { column: col, dir: "asc" };
      if (prev.dir === "asc") return { column: col, dir: "desc" };
      return null; // third click clears sort
    });
  };

  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table className="w-full text-sm">
        <thead>
          <tr>
            {cols.map((c) => {
              const active = sort?.column === c;
              const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
              const isNum = numericCols.has(c);
              return (
                <th
                  key={c}
                  onClick={() => onHeaderClick(c)}
                  className={cn(
                    "px-3 pt-0 pb-2 font-bold text-foreground whitespace-nowrap select-none cursor-pointer hover:text-link",
                    isNum ? "text-right" : "text-left"
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      isNum && "flex-row-reverse"
                    )}
                  >
                    {c}
                    <Icon className={cn("h-3 w-3", !active && "opacity-30")} />
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row, i) => (
            <tr
              key={i}
              className="border-b border-border/60 odd:bg-muted/40 transition-colors hover:!bg-accent"
            >
              {cols.map((c) => {
                const value = row[c];
                const display = formatCell(value);
                const linkBuilder = linkColumns[c];
                const isNum = numericCols.has(c);
                const cellCls = cn(
                  "px-3 py-2 whitespace-nowrap tabular-nums",
                  isNum ? "text-right" : "text-left"
                );
                if (linkBuilder && typeof value === "string" && value.length > 0) {
                  return (
                    <td key={c} className={cellCls}>
                      <a href={linkBuilder(value, row)} className="text-link hover:underline">
                        View Results
                      </a>
                    </td>
                  );
                }
                return (
                  <td key={c} className={cellCls}>
                    {display}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function compareValues(a: unknown, b: unknown): number {
  // null/undefined sort last in either direction
  const aNil = a === null || a === undefined || a === "";
  const bNil = b === null || b === undefined || b === "";
  if (aNil && bNil) return 0;
  if (aNil) return 1;
  if (bNil) return -1;

  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);

  // Try to coerce to numbers when both look numeric (e.g. "100" vs "80", or rank strings).
  const aNum = toNumeric(a);
  const bNum = toNumeric(b);
  if (aNum !== null && bNum !== null) return aNum - bNum;

  // Race times like "1:35.81" — convert M:SS.xx to seconds when both match.
  const aTime = toRaceTime(a);
  const bTime = toRaceTime(b);
  if (aTime !== null && bTime !== null) return aTime - bTime;

  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

function toNumeric(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s === "") return null;
  // Strip leading rank prefixes like "12 (45)" → take the leading number.
  const match = s.match(/^-?\d+(\.\d+)?/);
  if (!match) return null;
  // Only treat as numeric if the WHOLE thing parses, or it has the "N (M)" pattern.
  if (/^-?\d+(\.\d+)?$/.test(s) || /^-?\d+(\.\d+)?\s*\(\d+\)$/.test(s)) {
    return Number(match[0]);
  }
  return null;
}

function toRaceTime(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^(\d+):(\d{2})\.(\d{1,3})$/);
  if (!m) return null;
  const [, mm, ss, frac] = m;
  return Number(mm) * 60 + Number(ss) + Number(`0.${frac}`);
}
