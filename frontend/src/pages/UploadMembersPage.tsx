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

export function UploadMembersPage() {
  const [season, setSeason] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const seasonsQuery = useQuery({
    queryKey: ["seasons"],
    queryFn: async () => (await api.get<string[]>("/lookups/seasons")).data,
  });
  const seasons = seasonsQuery.data ?? [];
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Array<Record<string, unknown>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onUpload = async () => {
    if (!season || !file) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const fd = new FormData();
      fd.append("season", season);
      fd.append("file", file);
      const r = await api.post<{ preview: Array<Record<string, unknown>> }>(
        "/admin/upload-members",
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
      <PageHeader title="Upload Members Data" />
      <p className="text-sm text-muted-foreground">
        Upload the members CSV file from Admin Ski Racing.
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

      {!season && (
        <div className="text-sm text-muted-foreground">
          Please select a season before you can update the members file.
        </div>
      )}

      {season && (
        <div className="space-y-3">
          <Label>Members CSV from Admin Ski Racing</Label>
          <input
            type="file"
            accept=".csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block text-sm"
          />
          <Button disabled={!file || busy} onClick={onUpload}>
            {busy ? "Uploading…" : "Upload"}
          </Button>
        </div>
      )}

      {error && <div className="text-sm text-destructive">{error}</div>}

      {preview && (
        <SectionCard title="Preview of latest members data" bodyClassName="p-0">
          <DataTable rows={preview} />
        </SectionCard>
      )}
    </div>
  );
}
