// The app's primary navigation, rendered by Shopify Admin in its own sidebar.
//
// Two implementations live here because the app is mid-migration, and which one a merchant
// gets is decided per store by services/redesignFlag.server.ts:
//
//   legacy  — App Bridge's `ui-nav-menu` via @shopify/app-bridge-react's <NavMenu>, with the
//             four items production has today.
//   next    — App Bridge's `s-app-nav`, with the five daily workflows promoted out of Settings
//             and Home behind the app name.
//
// WHY THE SET CHANGES
//
// Requests and Widgets are daily work, and today both are reached through Settings — which
// docs/14_INFORMATION_ARCHITECTURE.md explicitly reserves for "configuration that is
// infrequent". Promoting them is the whole point of the navigation change; Settings keeps only
// what a merchant visits rarely.
//
// WHY `rel="home"`
//
// App Bridge hides the link marked `rel="home"` from the rendered menu and routes the app name
// itself there. So Home is reachable, is not a fifth competing item, and the first visible item
// is the one a merchant actually came for.
//
// WHY EVERY HREF CARRIES THE QUERY STRING
//
// Shopify Admin puts this app's embedded context — host, embedded, id_token, shop, session,
// locale — on the iframe URL as query parameters, not in the path. A bare "/app/reviews" drops
// all of it. This mirrors what the existing NavMenu already does correctly, and what several
// in-app links elsewhere still get wrong (see ui/AppLink.tsx).
import type { MouseEvent } from "react";
import { NavMenu } from "@shopify/app-bridge-react";

export interface AppNavItem {
  label: string;
  path: string;
  /** The app's landing page. App Bridge hides it from the menu and routes the app name to it. */
  home?: boolean;
}

/** Production's navigation today: four items, Dashboard first and visible. */
export const LEGACY_NAV_ITEMS: readonly AppNavItem[] = [
  { label: "Dashboard", path: "/app" },
  { label: "Reviews", path: "/app/reviews" },
  { label: "Analytics", path: "/app/analytics" },
  { label: "Settings", path: "/app/settings" },
];

/** The rebuilt navigation: the daily workflows, in the order a merchant works through them. */
export const NEXT_NAV_ITEMS: readonly AppNavItem[] = [
  { label: "Home", path: "/app", home: true },
  { label: "Reviews", path: "/app/reviews" },
  { label: "Requests", path: "/app/requests" },
  { label: "Widgets", path: "/app/widgets" },
  { label: "Analytics", path: "/app/analytics" },
  { label: "Settings", path: "/app/settings" },
];

/** `rel` is not on Polaris's `s-link` props; spread so the one untyped attribute stays visible. */
const HOME_LINK = { rel: "home" };

interface AppNavProps {
  /** The current embedded-context query string, appended to every destination. */
  search: string;
  /** True for a store the rebuilt navigation has been turned on for. */
  next: boolean;
  /** Legacy only: turns a left-click into a React Router transition. */
  onLegacyNavClick: (event: MouseEvent<HTMLAnchorElement>, path: string) => void;
}

export function AppNav({ search, next, onLegacyNavClick }: AppNavProps) {
  if (!next) {
    return (
      <NavMenu>
        {LEGACY_NAV_ITEMS.map((item) => (
          <a
            key={item.path}
            href={`${item.path}${search}`}
            onClick={(event) => onLegacyNavClick(event, item.path)}
          >
            {item.label}
          </a>
        ))}
      </NavMenu>
    );
  }

  // No click handler: `s-link` performs the route change itself, without a full page reload,
  // which is the behaviour the legacy anchors had to reconstruct by hand. Whether that holds in
  // a real embedded admin is the one thing this cannot prove outside one — which is why it is
  // behind a per-store flag that is off for everyone by default.
  return (
    <s-app-nav>
      {NEXT_NAV_ITEMS.map((item) => (
        <s-link key={item.path} href={`${item.path}${search}`} {...(item.home ? HOME_LINK : {})}>
          {item.label}
        </s-link>
      ))}
    </s-app-nav>
  );
}
