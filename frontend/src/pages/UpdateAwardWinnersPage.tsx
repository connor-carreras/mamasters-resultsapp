import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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

interface Winner {
  season: string;
  winner_name: string;
}

/**
 * Insert-only editor for award winners. Existing rows are shown read-only; the
 * backend has no update/delete route, so a mistake has to be fixed in MotherDuck.
 */
export function UpdateAwardWinnersPage() {
  const qc = useQueryClient();
  const [award, setAward] = useState<string | null>(null);
  const [season, setSeason] = useState("");
  const [winnerName, setWinnerName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The row just saved, highlighted in the table for a few seconds.
  const [justSaved, setJustSaved] = useState<Winner | null>(null);

  const awardsQuery = useQuery({
    queryKey: ["admin-awards"],
    queryFn: async () => (await api.get<string[]>("/admin/award-winners/awards")).data,
  });

  const winnersQuery = useQuery({
    queryKey: ["admin-award-winners", award],
    queryFn: async () =>
      (await api.get<Winner[]>("/admin/award-winners", { params: { award } })).data,
    enabled: Boolean(award),
  });

  useEffect(() => {
    if (!justSaved) return;
    const t = setTimeout(() => setJustSaved(null), 4000);
    return () => clearTimeout(t);
  }, [justSaved]);

  const onAwardChange = (v: string) => {
    setAward(v || null);
    setMessage(null);
    setError(null);
    setJustSaved(null);
  };

  const canSave = Boolean(award) && season.trim() !== "" && winnerName.trim() !== "" && !busy;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave || !award) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const r = await api.post<{ award: string; season: string; winner_name: string }>(
        "/admin/award-winners",
        { award, season, winner_name: winnerName }
      );
      setMessage(`Saved: ${r.data.winner_name} — ${r.data.award} ${r.data.season}`);
      setJustSaved({ season: r.data.season, winner_name: r.data.winner_name });
      setSeason("");
      setWinnerName("");
      await qc.invalidateQueries({ queryKey: ["admin-award-winners", award] });
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: string } }; message?: string };
      setError(ex.response?.data?.error ?? ex.message ?? "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const winners = winnersQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Update Award Winners" />
      <p className="text-sm text-muted-foreground">
        Choose an award to see its previous winners, then add a new winner. Saved winners can't be
        edited or removed here — contact the site admin to fix a mistake.
      </p>

      <div>
        <Label className="mb-1 block">Award</Label>
        <Select value={award ?? ""} onValueChange={onAwardChange}>
          <SelectTrigger className="md:w-64">
            <SelectValue placeholder="Choose an award..." />
          </SelectTrigger>
          <SelectContent>
            {(awardsQuery.data ?? []).map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {award && (
        <div className="space-y-6">
          <form onSubmit={save} className="space-y-3 rounded-md border p-4">
            <h2 className="text-sm font-semibold">Add a winner</h2>
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div>
                <Label htmlFor="award-season" className="mb-1 block">
                  Season
                </Label>
                <Input
                  id="award-season"
                  className="md:w-32"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="e.g. 2027"
                  value={season}
                  onChange={(e) => setSeason(e.target.value)}
                />
              </div>
              <div className="md:flex-1">
                <Label htmlFor="award-winner" className="mb-1 block">
                  Winner name
                </Label>
                <Input
                  id="award-winner"
                  className="md:max-w-sm"
                  maxLength={100}
                  placeholder="First Last"
                  value={winnerName}
                  onChange={(e) => setWinnerName(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={!canSave}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </div>
            {message && <div className="text-sm text-green-700">{message}</div>}
            {error && <div className="text-sm text-destructive">{error}</div>}
          </form>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Previous winners</h2>
            {winnersQuery.isLoading ? (
              <div className="text-sm text-muted-foreground">Loading…</div>
            ) : winnersQuery.isError ? (
              <div className="text-sm text-destructive">Couldn't load winners.</div>
            ) : winners.length === 0 ? (
              <div className="text-sm text-muted-foreground">No winners recorded yet.</div>
            ) : (
              <div className="overflow-x-auto rounded-md border md:max-w-xl">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-left w-28">Season</th>
                      <th className="px-3 py-2 text-left">Winner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {winners.map((w, i) => {
                      const fresh =
                        justSaved?.season === w.season && justSaved?.winner_name === w.winner_name;
                      return (
                        <tr
                          key={`${w.season}-${w.winner_name}-${i}`}
                          className={cn("border-t transition-colors", fresh && "bg-green-50")}
                        >
                          <td className="px-3 py-1.5">{w.season}</td>
                          <td className="px-3 py-1.5">{w.winner_name}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
