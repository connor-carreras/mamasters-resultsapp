import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { LogIn, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { TopHeader } from "@/components/TopHeader";
import { ReportSwitcher } from "@/components/ReportSwitcher";
import { Button } from "@/components/ui/button";
import { groupsForRole, type NavItem } from "@/lib/reportNav";
import { cn } from "@/lib/utils";

function NavGroup({ title, items }: { title: string; items: NavItem[] }) {
  return (
    <div className="mb-5">
      <div className="px-6 mb-1.5 text-[10px] uppercase tracking-[0.15em] font-bold text-muted-foreground">
        {title}
      </div>
      <div className="flex flex-col">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end
            className={({ isActive }) =>
              cn(
                "px-6 py-1.5 text-sm text-foreground/75 hover:bg-muted hover:text-foreground transition-colors",
                isActive &&
                  // Same pale blue the tables use for row rollover (`hover:!bg-accent`).
                  "bg-accent text-accent-foreground font-semibold hover:bg-accent hover:text-accent-foreground"
              )
            }
          >
            {it.label}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

export function Layout() {
  const { role, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col bg-white md:h-screen md:overflow-hidden">
      <TopHeader />
      <div className="flex-1 flex w-full md:min-h-0">
        {/* Desktop sidebar — md+ only. Below md this same navigation is the
            in-page <ReportSwitcher />, so the masthead can stay a faithful
            port of mamasters.org with no app-only control bolted onto it. */}
        <aside className="hidden md:flex w-72 shrink-0 bg-white border-r border-border pt-8 pb-4 flex-col overflow-y-auto">
          {groupsForRole(role).map((g) => (
            <NavGroup key={g.title} title={g.title} items={g.items} />
          ))}

          <div className="mt-auto px-6 pt-3 border-t border-border">
            {role ? (
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Signed in as {role}</div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start px-2"
                  onClick={async () => {
                    await logout();
                    navigate("/login");
                  }}
                >
                  <LogOut className="h-4 w-4 mr-2" /> Logout
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() => navigate("/login")}
              >
                <LogIn className="h-4 w-4 mr-2" /> Admin Login
              </Button>
            )}
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-6 md:px-12 lg:px-20 pt-6 sm:pt-8 pb-8 sm:pb-10 md:pb-16 md:overflow-y-auto">
          <ReportSwitcher className="md:hidden mb-6" />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
