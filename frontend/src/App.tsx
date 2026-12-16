import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { LoginPage } from "@/pages/LoginPage";
import { ResultsPage } from "@/pages/ResultsPage";
import { TeamResultsPage } from "@/pages/TeamResultsPage";
import { PaCupPage } from "@/pages/PaCupPage";
import { FinalsAbilityPage } from "@/pages/FinalsAbilityPage";
import { SeasonByGenderPage } from "@/pages/SeasonByGenderPage";
import { SeasonByClassPage } from "@/pages/SeasonByClassPage";
import { SeasonByTeamPage } from "@/pages/SeasonByTeamPage";
import { SeasonalAwardsPage } from "@/pages/SeasonalAwardsPage";
import { AdminInstructionsPage } from "@/pages/AdminInstructionsPage";
import { UploadResultsPage } from "@/pages/UploadResultsPage";
import { UploadMembersPage } from "@/pages/UploadMembersPage";
import { UpdateSchedulePage } from "@/pages/UpdateSchedulePage";
import { UpdateAwardWinnersPage } from "@/pages/UpdateAwardWinnersPage";
import { RacePdfsPage } from "@/pages/RacePdfsPage";
import { useAuth, Role } from "@/lib/auth";

// Racer Lookup carries the charting library (recharts); load it only when
// someone opens that page so every other page stays light.
const RacerLookupPage = lazy(() =>
  import("@/pages/RacerLookupPage").then((m) => ({ default: m.RacerLookupPage }))
);

function RequireRole({ roles, children }: { roles: Role[]; children: JSX.Element }) {
  const { role, loading } = useAuth();
  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!roles.includes(role)) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/results" replace />} />

        {/* Public race + season reports */}
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/team" element={<TeamResultsPage />} />
        <Route
          path="/racer"
          element={
            <Suspense fallback={<div className="text-sm text-muted-foreground">Loading…</div>}>
              <RacerLookupPage />
            </Suspense>
          }
        />
        <Route path="/pa-cup" element={<PaCupPage />} />
        <Route path="/finals-ability" element={<FinalsAbilityPage />} />
        <Route path="/season/by-gender" element={<SeasonByGenderPage />} />
        <Route path="/season/by-class" element={<SeasonByClassPage />} />
        <Route path="/season/by-team" element={<SeasonByTeamPage />} />
        <Route path="/season/awards" element={<SeasonalAwardsPage />} />

        {/* Admin */}
        <Route
          path="/admin"
          element={
            <RequireRole roles={["Admin"]}>
              <AdminInstructionsPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/upload-results"
          element={
            <RequireRole roles={["Admin"]}>
              <UploadResultsPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/upload-members"
          element={
            <RequireRole roles={["Admin"]}>
              <UploadMembersPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/update-schedule"
          element={
            <RequireRole roles={["Admin"]}>
              <UpdateSchedulePage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/update-award-winners"
          element={
            <RequireRole roles={["Admin"]}>
              <UpdateAwardWinnersPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/race-pdfs"
          element={
            <RequireRole roles={["Admin"]}>
              <RacePdfsPage />
            </RequireRole>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/results" replace />} />
    </Routes>
  );
}
