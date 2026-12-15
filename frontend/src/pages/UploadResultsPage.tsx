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
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/DataTable";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";

export function UploadResultsPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [race, setRace] = useState<string | null>(null);
  const [software, setSoftware] = useState<"Split Second" | "Vola" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Array<Record<string, unknown>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const seasonsQuery = useQuery({
    queryKey: ["seasons"],
    queryFn: async () => (await api.get<string[]>("/lookups/seasons")).data,
  });
  const seasons = seasonsQuery.data ?? [];

  const races = useQuery({
    queryKey: ["scheduled-races", season],
    queryFn: async () =>
      (await api.get<string[]>("/lookups/scheduled-races", { params: { season } })).data,
    enabled: Boolean(season),
  });

  const onUpload = async () => {
    if (!season || !race || !software || !file) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const fd = new FormData();
      fd.append("season", season);
      fd.append("race", race);
      fd.append("software", software);
      fd.append("file", file);
      const r = await api.post<{ preview: Array<Record<string, unknown>> }>(
        "/admin/upload-results",
        fd
      );
      setPreview(r.data.preview);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } }; message?: string };
      setError(e.response?.data?.error ?? e.message ?? "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Upload Race Results" />
      <p className="text-sm text-muted-foreground">
        Upload the results from the most recent race. Once successful, use the other tabs to calculate team
        scores and season standings.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <Label className="mb-1 block">Season</Label>
          <Select
            value={season ?? ""}
            onValueChange={(v) => {
              setSeason(v || null);
              setRace(null);
            }}
          >
            <SelectTrigger>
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

        <div>
          <Label className="mb-1 block">Race Name</Label>
          <Select value={race ?? ""} onValueChange={(v) => setRace(v || null)} disabled={!season}>
            <SelectTrigger>
              <SelectValue placeholder={season ? "Choose a race..." : "Pick a season first"} />
            </SelectTrigger>
            <SelectContent>
              {(races.data ?? []).map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="mb-1 block">Timing Software</Label>
          <div className="flex gap-2">
            <Button
              variant={software === "Split Second" ? "default" : "outline"}
              size="sm"
              onClick={() => setSoftware("Split Second")}
            >
              Split Second
            </Button>
            <Button
              variant={software === "Vola" ? "default" : "outline"}
              size="sm"
              onClick={() => setSoftware("Vola")}
            >
              Vola
            </Button>
          </div>
        </div>
      </div>

      {race && software && (
        <div className="space-y-3">
          <Label>Upload the {software === "Vola" ? "Vola exported" : "NATFis"} XML file</Label>
          <input
            type="file"
            accept=".xml"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block text-sm"
          />
          <Button disabled={!file || busy} onClick={onUpload}>
            {busy ? "Uploading…" : "Upload"}
          </Button>
        </div>
      )}

      {!race && (
        <div className="text-sm text-muted-foreground">
          Please select a race and timing software before you can upload results.
        </div>
      )}

      {error && <div className="text-sm text-destructive">{error}</div>}

      {preview && (
        <SectionCard title="Preview of raw results data" bodyClassName="p-0">
          <DataTable rows={preview} />
        </SectionCard>
      )}
    </div>
  );
}
