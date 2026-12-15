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

const FA_SEASONS = ["2025-2026", "2024-2025"];

export function FinalsAbilityPage() {
  const [season, setSeason] = useState<string | null>(null);

  const data = useQuery({
    queryKey: ["finals-ability", season],
    queryFn: async () =>
      (await api.get<{ sections: Section[] }>("/finals-ability", { params: { season } })).data,
    enabled: Boolean(season),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finals Ability Class Results"
        subtitle="Awards groupings based on overall season performance and known ability"
      />

      <Disclosure title="Understand finals ability class scoring">
        <p>
          Groups give every racer a chance for a medal who may not normally place in their age class.
          Groups are based on each racer's overall season performance and known ability.
        </p>
      </Disclosure>

      <SeasonRaceFilters season={season} setSeason={setSeason} seasons={FA_SEASONS} />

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
