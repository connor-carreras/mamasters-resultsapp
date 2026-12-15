import { useState } from "react";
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

const PA_CUP_SEASONS = ["2025-2026", "2024-2025"];

export function PaCupPage() {
  const [season, setSeason] = useState<string | null>(null);

  const data = useQuery({
    queryKey: ["pa-cup", season],
    queryFn: async () => (await api.get<{ sections: Section[] }>("/pacup", { params: { season } })).data,
    enabled: Boolean(season),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pennsylvania Cup Standings"
        subtitle="Cumulative ability-class scoring across the PA Cup mini-series"
      />

      <Disclosure title="Understand Pennsylvania Cup scoring">
        <ol className="list-decimal pl-6 space-y-1">
          <li>You must participate in all races designated as part of the PA Cup mini-series.</li>
          <li>Racers are grouped into four ability classes based on the first race.</li>
          <li>Old World Cup points are awarded by finish position within ability class.</li>
          <li>Total points across the series determine PA Cup standing.</li>
          <li>DNFs and DSQs receive 0 points.</li>
        </ol>
      </Disclosure>

      <SeasonRaceFilters season={season} setSeason={setSeason} seasons={PA_CUP_SEASONS} />

      {!season && <div className="text-sm text-muted-foreground">No season selected.</div>}

      {data.isLoading && <div>Loading…</div>}

      {data.data?.sections.map((s) => (
        <SectionCard key={s.header} title={s.header} bodyClassName="p-0">
          <DataTable rows={s.rows} />
        </SectionCard>
      ))}
    </div>
  );
}
