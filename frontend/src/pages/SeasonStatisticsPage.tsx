import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";

export function SeasonStatisticsPage() {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .post<{ url: string }>("/dive/embed-session")
      .then((r) => setUrl(r.data.url))
      .catch((err) => setError(err.response?.data?.error ?? err.message));
  }, []);

  return (
    <div className="space-y-4">
      <PageHeader title="Season Statistics" />
      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </div>
      )}
      {!url && !error && <div className="text-sm text-muted-foreground">Loading dive…</div>}
      {url && (
        <iframe src={url} className="w-full border rounded-md" style={{ height: 800 }} title="MotherDuck Dive" />
      )}
    </div>
  );
}
