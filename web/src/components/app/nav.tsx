import { MEMBERSHIP_LINKS } from "@/lib/access/config";

/**
 * App sidebar entries. Status honesty (DESIGN-BRIEF §1.2): an entry links only
 * once its page works with real data. Until then it is shown disabled with its
 * status. When a feature ships, set `href` and remove `soon`.
 */

export type NavItem = {
  label: string;
  icon: keyof typeof ICONS;
  /** Set only when the page exists and works. */
  href?: string;
  /** Status shown on a disabled entry. */
  soon?: string;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Research",
    items: [
      { label: "Home", icon: "home", href: "/app" },
      { label: "Discover", icon: "discover", href: "/app/discover" },
      { label: "Investigate", icon: "investigate", href: "/app/investigate" },
      { label: "Verify", icon: "verify", href: "/app/verify" },
    ],
  },
  {
    label: "Saved",
    items: [
      { label: "Watchlist", icon: "watchlist", href: "/app/watchlist" },
      { label: "Case Files", icon: "cases", href: "/app/case-files" },
    ],
  },
  {
    label: "Account",
    items: [{ label: "Membership & Credits", icon: "account", href: MEMBERSHIP_LINKS ? "/app/membership" : undefined }],
  },
  {
    label: "Coming",
    items: [
      { label: "Dev Watch", icon: "devwatch", soon: "JAN '27" },
      { label: "Alerts", icon: "alerts", soon: "JAN '27" },
    ],
  },
];

const ICONS = {
  home: (
    <>
      <path d="M4 11.5 12 5l8 6.5" />
      <path d="M6 10v9h12v-9" />
    </>
  ),
  discover: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5" />
    </>
  ),
  investigate: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  verify: (
    <>
      <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  watchlist: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  cases: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  account: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  devwatch: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2 .7 3.2 2.6 3.5 5.4" />
    </>
  ),
  alerts: <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />,
};

export function NavIcon({ name }: { name: NavItem["icon"] }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden
      className="size-[17px] shrink-0"
    >
      {ICONS[name]}
    </svg>
  );
}
