import { useState } from "react";
import { api } from "@/lib/api";
import { SeasonRaceFilters } from "@/components/SeasonRaceFilters";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

interface RegenerateTable {
  table: string;
  status: "ok" | "error";
  rows?: number;
  error?: string;
}

export function RacePdfsPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [race, setRace] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<RegenerateTable[] | null>(null);

  const regenerate = async () => {
    if (!season || !race) return;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const r = await api.post<{ tables: RegenerateTable[] }>("/pdfs/regenerate", { season, race });
      setReport(r.data.tables);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string; tables?: RegenerateTable[] } }; message?: string };
      // Even partial failures (HTTP 207) come through axios as an error — surface what worked.
      if (e.response?.data?.tables) setReport(e.response.data.tables);
      setError(e.response?.data?.error ?? e.message ?? "Regenerate failed");
    } finally {
      setBusy(false);
    }
  };

  const pdfHref = (kind: string) =>
    `/api/pdfs/${kind}?season=${encodeURIComponent(season ?? "")}&race=${encodeURIComponent(race ?? "")}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Generate Result PDFs" />

      <div className="flex flex-col md:flex-row md:items-end gap-4">
        <div className="flex-1 min-w-0">
          <SeasonRaceFilters
            season={season}
            setSeason={(s) => {
              setSeason(s);
              setRace(null);
            }}
            race={race}
            setRace={setRace}
            raceSource="team-races"
            wideRace
          />
        </div>
        <div className="flex items-end">
          <Button variant="outline" onClick={regenerate} disabled={!race || busy}>
            {busy ? "Regenerating…" : "Re-generate PDFs"}
          </Button>
        </div>
      </div>

      {!race && <div className="text-sm text-muted-foreground">No race selected.</div>}
      {error && <div className="text-sm text-destructive">{error}</div>}

      {report && (
        <div className="rounded-md border bg-muted/30 p-3 text-sm">
          <div className="font-semibold mb-1">Regeneration result</div>
          <ul className="space-y-0.5">
            {report.map((t) => (
              <li key={t.table} className={t.status === "error" ? "text-destructive" : "text-foreground"}>
                <span className="font-mono">{t.table}</span>:{" "}
                {t.status === "ok"
                  ? `inserted ${t.rows ?? 0} row${t.rows === 1 ? "" : "s"}`
                  : `error — ${t.error}`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {race && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SectionCard title="Race Results (Individual)">
            <div className="space-y-2 flex flex-col items-start">
              <Button asChild variant="secondary">
                <a href={pdfHref("by-gender")} download>
                  Download Results by Gender
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href={pdfHref("by-class")} download>
                  Download Results by Class
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href={pdfHref("overall")} download>
                  Download Overall Results
                </a>
              </Button>
            </div>
          </SectionCard>
          <SectionCard title="Race Results (Team)">
            <Button asChild variant="secondary">
              <a href={pdfHref("by-team")} download>
                Download Results by Team
              </a>
            </Button>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
