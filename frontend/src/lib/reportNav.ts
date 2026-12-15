import type { Role } from "@/lib/auth";

export interface NavItem {
  to: string;
  label: string;
}

export interface NavGroupSpec {
  title: string;
  items: NavItem[];
}

export const RACE_REPORTS: NavItem[] = [
  { to: "/results", label: "Race Results (Individual)" },
  { to: "/team", label: "Race Results (Team)" },
  { to: "/racer", label: "Racer Lookup" },
  { to: "/pa-cup", label: "Pennsylvania Cup" },
  { to: "/finals-ability", label: "Finals Ability Class" },
];

export const SEASON_STANDINGS: NavItem[] = [
  { to: "/season/by-gender", label: "Season Standings by Gender" },
  { to: "/season/by-class", label: "Season Standings by Class" },
  { to: "/season/by-team", label: "Team Season Standings" },
  { to: "/season/awards", label: "Seasonal Awards" },
];

export const DATA_TOOLS: NavItem[] = [
  { to: "/admin", label: "Instructions" },
  { to: "/admin/upload-results", label: "Upload Race Results" },
  { to: "/admin/race-pdfs", label: "Generate Result PDFs" },
  { to: "/admin/upload-members", label: "Update Members File" },
  { to: "/admin/update-schedule", label: "Update Season Schedule" },
  { to: "/admin/update-award-winners", label: "Update Award Winners" },
];

export const BOARD_PAGES: NavItem[] = [
  { to: "/board/season-statistics", label: "Season Statistics" },
];

/**
 * The single source of truth for report navigation, shared by the desktop
 * sidebar and the mobile switcher so the two can never drift apart.
 *
 * Board Data is gated on `Board` alone — deliberately, and it must stay that
 * way. Admin is a data-tools role, not a governance one, and board data is not
 * theirs to see; the route and the `/api/dive` guard enforce the same rule.
 */
export function groupsForRole(role: Role): NavGroupSpec[] {
  const groups: NavGroupSpec[] = [];
  if (role === "Board") groups.push({ title: "Board Data", items: BOARD_PAGES });
  if (role === "Admin") groups.push({ title: "Data Tools", items: DATA_TOOLS });
  groups.push({ title: "Race Reports", items: RACE_REPORTS });
  groups.push({ title: "Season Standings", items: SEASON_STANDINGS });
  return groups;
}
