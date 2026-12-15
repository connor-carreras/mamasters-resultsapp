import { useLocation, useNavigate } from "react-router-dom";
import { LogIn, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { groupsForRole } from "@/lib/reportNav";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/**
 * Mobile report navigation. Below `md` the sidebar isn't site chrome — it's a
 * report switcher — so it belongs to the page rather than the masthead, which
 * leaves the header free to match mamasters.org exactly.
 *
 * Styled as a Label-over-Select pair so it reads as one of the page's own
 * filters, matching `SeasonRaceFilters` directly beneath it.
 */
export function ReportSwitcher({ className }: { className?: string }) {
  const { role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const groups = groupsForRole(role);
  // Only ever show a value this role actually has. An unmatched pathname falls
  // through to the placeholder rather than displaying someone else's report.
  const current = groups.some((g) => g.items.some((i) => i.to === location.pathname))
    ? location.pathname
    : "";

  return (
    <div className={cn("flex items-end gap-2", className)}>
      <div className="flex-1 min-w-0">
        <Label htmlFor="report-switcher" className="mb-1 block">
          Report
        </Label>
        <Select value={current} onValueChange={(v) => navigate(v)}>
          <SelectTrigger id="report-switcher">
            <SelectValue placeholder="Choose a report..." />
          </SelectTrigger>
          <SelectContent>
            {groups.map((g) => (
              <SelectGroup key={g.title}>
                <SelectLabel>{g.title}</SelectLabel>
                {g.items.map((i) => (
                  <SelectItem key={i.to} value={i.to}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* The sidebar footer's auth control, which mobile no longer renders. */}
      {role ? (
        <Button
          size="sm"
          variant="ghost"
          className="shrink-0"
          onClick={async () => {
            await logout();
            navigate("/login");
          }}
        >
          <LogOut className="h-4 w-4 mr-2" /> Logout
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={() => navigate("/login")}
        >
          <LogIn className="h-4 w-4 mr-2" /> Login
        </Button>
      )}
    </div>
  );
}
