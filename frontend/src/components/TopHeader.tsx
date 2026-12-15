import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type FocusEvent } from "react";
import { NavLink, useLocation } from "react-router-dom";

const SITE = "https://mamasters.org";

interface NavItem {
  label: string;
  href?: string;
  /** Set instead of `href` to route inside this app rather than leaving for the website. */
  to?: string;
  /** Live's toggle aria-label names the Drupal menu title, which differs from the short label. */
  menuTitle?: string;
  children?: Array<{ label: string; href: string }>;
}

/** Mirrors the redesigned mamasters.org main menu (`.mam-header`), in live order.
 *  "Results" is the one entry pointed at this app instead of the website —
 *  it's the page you're already on. */
const NAV: NavItem[] = [
  {
    label: "About",
    menuTitle: "About Us",
    href: `${SITE}/about-us`,
    children: [{ label: "Contact Us", href: `${SITE}/contact-us` }],
  },
  { label: "News", href: `${SITE}/news` },
  {
    label: "Schedule",
    menuTitle: "Schedule & Training",
    href: `${SITE}/ma_schedule`,
    children: [
      { label: "Mid Atlantic Masters Schedule", href: `${SITE}/ma_schedule` },
      { label: "Race Training Opportunities", href: `${SITE}/training` },
      { label: "Where We Race", href: `${SITE}/races` },
    ],
  },
  {
    label: "Rules",
    menuTitle: "Equipment & Rules",
    href: `${SITE}/rules/mid-atlantic`,
    children: [
      { label: "Mid-Atlantic Rules of Competition", href: `${SITE}/rules/mid-atlantic` },
      {
        label: "USSS Rules of Competition",
        href: "https://usskiandsnowboard.org/masters/masters-equipment-rules",
      },
    ],
  },
  { label: "Results", to: "/results" },
  { label: "Sponsors", href: `${SITE}/sponsors` },
  {
    label: "Apparel",
    href: "https://teamlocker.squadlocker.com/stores/mid-atlantic-masters-ski-racing#/lockers/mid-atlantic-masters-ski-racing",
  },
  {
    label: "Join us",
    menuTitle: "Join Us!",
    href: `${SITE}/getting-started`,
    children: [
      { label: "Masters Ski Racing 101", href: `${SITE}/adult-ski-racing-101` },
      { label: "Getting Started", href: `${SITE}/getting-started` },
      { label: "Next Gen Masters Kick Start Program", href: `${SITE}/next-gen-masters-kick-start` },
      { label: "Race with a Friend Referral Program", href: `${SITE}/race-with-a-friend` },
    ],
  },
];

/** Live styles "Join us" as a CTA by selector: `a[href$="/getting-started"]`. */
const isCta = (href?: string) => !!href?.endsWith("/getting-started");

// site-redesign.js: hover only opens submenus on a wide screen with a real mouse.
const DESKTOP = "(min-width: 1200px)";
const DESKTOP_HOVER = "(min-width: 1200px) and (hover: hover) and (pointer: fine)";

// `.mam-navigation .menu a` and its two media-query overrides.
const LINK_BASE =
  "block font-normal no-underline hover:no-underline transition-[background] duration-300 " +
  "max-[1199px]:text-center";
const HOVER_BG = "hover:bg-[#77889966]";
// Top-level: 18px, 2em .8em. 1200–1500: 16px, .55em sides. <1200: 1em all round.
const TOP_LINK =
  `${LINK_BASE} ${HOVER_BG} text-[#333] text-[18px] leading-none py-[2em] px-[.8em] ` +
  "min-[1200px]:max-[1500px]:text-[16px] min-[1200px]:max-[1500px]:px-[.55em] max-[1199px]:p-[1em]";
// The CTA selector out-specifies every padding/margin rule above, at every width.
const CTA_LINK =
  `${LINK_BASE} text-[18px] leading-none min-[1200px]:max-[1500px]:text-[16px] ` +
  "bg-[#c6303a] hover:bg-[#a8232c] text-white py-[.85em] px-[1.4em] mx-[.3em]";
// `.mam-submenu a`: 16px, 14px 18px, lh 1.35 — then the later `.menu a` media rules win.
const SUB_LINK =
  `${LINK_BASE} ${HOVER_BG} text-[#333] text-[16px] leading-[1.35] py-[14px] px-[18px] ` +
  "min-[1200px]:max-[1500px]:px-[.55em] max-[1199px]:p-[1em]";
// Live's mobile `a[href$="/getting-started"]` margin rule also catches this child link.
const SUB_CTA_MARGIN = "max-[1199px]:mt-[.6em] max-[1199px]:mx-[1em] max-[1199px]:mb-[1em]";

/**
 * Port of the redesigned mamasters.org masthead — `<header class="mam-header">`, styled
 * by `/themes/mamasters/css/site-redesign.css` and driven by `/themes/mamasters/js/site-redesign.js`.
 *
 * ≥1200px: wordmark + sanction mark, then the menu pushed right; dropdowns open on mouse
 * hover, and each parent carries a ⌄ disclosure button that is visually hidden unless
 * keyboard-focused. <1200px: branding centred, a full-width "Menu" button, and below it the
 * stacked menu; ⌄ buttons expand submenus in place. Parent links always navigate.
 *
 * Deliberate deviations, forced by this being an app and not the site:
 *  - No `position: sticky`. The app shell already pins the header and scrolls only <main>.
 *  - No Drupal toolbar offsets, and no hidden-until-JS enhancement: React is always "ready",
 *    so this renders live's `.mam-navigation-ready` state directly.
 *  - The menu also closes on in-app route changes, standing in for live's full page load.
 */
export function TopHeader() {
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const toggleRefs = useRef(new Map<string, HTMLButtonElement>());
  const [menuOpen, setMenuOpen] = useState(false);
  // One level of submenus, so a single open label also gives "collapse siblings".
  const [expanded, setExpanded] = useState<string | null>(null);
  const location = useLocation();

  const close = useCallback(() => {
    setExpanded(null);
    setMenuOpen(false);
  }, []);

  // Outside click closes everything; crossing 1200px resets the menu.
  useEffect(() => {
    const onDocClick = (e: globalThis.MouseEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) close();
    };
    const mq = window.matchMedia(DESKTOP);
    document.addEventListener("click", onDocClick);
    mq.addEventListener("change", close);
    return () => {
      document.removeEventListener("click", onDocClick);
      mq.removeEventListener("change", close);
    };
  }, [close]);

  useEffect(close, [location.pathname, close]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape") return;
    const openLi = (e.target as HTMLElement).closest<HTMLElement>("[data-expanded='true']");
    if (openLi && expanded) {
      const toggle = toggleRefs.current.get(expanded);
      setExpanded(null);
      toggle?.focus();
      e.stopPropagation();
      return;
    }
    if (menuOpen) {
      close();
      menuButtonRef.current?.focus();
    }
  };

  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!headerRef.current?.contains(e.relatedTarget as Node | null)) setExpanded(null);
  };

  return (
    <header
      ref={headerRef}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="mam-header relative z-30 w-full bg-white font-masthead text-[18px] font-normal text-[#333]
        [font-feature-settings:normal] min-[1200px]:shadow-[0_3px_4px_#0002]"
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center max-[1199px]:justify-center">
        <a
          href={`${SITE}/`}
          aria-label="Mid-Atlantic Masters home"
          className="block shrink-0 no-underline hover:no-underline"
        >
          <img
            src="/logo.webp"
            width={278}
            height={94}
            alt="Mid-Atlantic Masters"
            className="block h-[100px] w-auto max-w-full object-contain
              min-[1200px]:max-[1500px]:h-[85px] max-[1199px]:h-[94px] max-[1199px]:max-w-[calc(100vw-100px)]"
          />
        </a>
        <img
          src="/us-masters.webp"
          width={58}
          height={85}
          alt="U.S. Ski & Snowboard Masters"
          className="mx-[11px] block h-[85px] w-[58px] shrink-0 object-contain
            min-[1200px]:max-[1500px]:mx-[6px] min-[1200px]:max-[1500px]:h-[75px] min-[1200px]:max-[1500px]:w-[48px]"
        />

        {/* Base `button` rule from mamasters.css, squared off by `.mam-menu-button`. */}
        <button
          ref={menuButtonRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mam-main-navigation"
          onClick={() => setMenuOpen((v) => !v)}
          className="hidden max-[1199px]:block w-full mt-[6px] appearance-none rounded-none border-2 border-[#345]
            bg-[#567] px-[1.2em] py-[.8em] text-white [font:inherit] cursor-pointer transition-all duration-300
            hover:bg-[#345]"
        >
          Menu
        </button>

        <div
          id="mam-main-navigation"
          className={`ml-auto max-[1199px]:m-0 max-[1199px]:w-full ${menuOpen ? "" : "max-[1199px]:hidden"}`}
        >
          <nav aria-label="Main navigation">
            <ul className="m-0 flex list-none flex-wrap items-center p-0 max-[1199px]:block">
              {NAV.map((item, i) => {
                const isOpen = expanded === item.label;
                const subId = `mam-nav-${i + 1}`;
                const linkCls = isCta(item.href)
                  ? CTA_LINK
                  : `${TOP_LINK} ${item.children ? "max-[1199px]:pl-[48px]" : ""}`;
                const hasHover = () => window.matchMedia(DESKTOP_HOVER).matches;

                return (
                  <li
                    key={item.label}
                    data-expanded={isOpen}
                    onPointerEnter={(e) => {
                      if (item.children && hasHover() && e.pointerType === "mouse") setExpanded(item.label);
                    }}
                    onPointerLeave={(e) => {
                      if (
                        item.children && hasHover() && e.pointerType === "mouse" &&
                        !e.currentTarget.contains(document.activeElement)
                      )
                        setExpanded((cur) => (cur === item.label ? null : cur));
                    }}
                    className={`relative p-0 ${item.children ? "flex flex-wrap items-center" : ""}`}
                  >
                    {item.to ? (
                      <NavLink
                        to={item.to}
                        className={({ isActive }) => `${linkCls} ${isActive ? "bg-[#77889966]" : ""}`}
                      >
                        {item.label}
                      </NavLink>
                    ) : (
                      <a href={item.href} className={`${linkCls} ${item.children ? "flex-1" : ""}`}>
                        {item.label}
                      </a>
                    )}

                    {item.children && (
                      <>
                        <button
                          ref={(el) => {
                            if (el) toggleRefs.current.set(item.label, el);
                            else toggleRefs.current.delete(item.label);
                          }}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={subId}
                          aria-label={`Show links under ${item.menuTitle ?? item.label}`}
                          onClick={() => setExpanded(isOpen ? null : item.label)}
                          className="mam-submenu-toggle m-0 min-h-[44px] min-w-[32px] cursor-pointer appearance-none
                            rounded-none border-0 bg-transparent px-[7px] py-[12px] text-[#136] shadow-none [font:inherit]
                            hover:bg-[#edf1f4] focus:bg-[#edf1f4] max-[1199px]:min-w-[48px]"
                        >
                          <span aria-hidden="true">⌄</span>
                        </button>
                        <div
                          id={subId}
                          className={`${isOpen ? "block" : "hidden"} absolute top-full z-[1] w-full min-w-[260px]
                            bg-white shadow-[0_4px_12px_#0003]
                            ${i >= 4 ? "left-auto right-0" : "left-0"}
                            max-[1199px]:static max-[1199px]:min-w-0 max-[1199px]:bg-[#edf1f4] max-[1199px]:shadow-none`}
                        >
                          <ul className="m-0 block list-none p-0">
                            {item.children.map((child) => (
                              <li key={child.label} className="relative p-0">
                                <a
                                  href={child.href}
                                  className={`${SUB_LINK} ${isCta(child.href) ? SUB_CTA_MARGIN : ""}`}
                                >
                                  {child.label}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
