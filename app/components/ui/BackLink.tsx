// The back action on a settings subpage.
//
// `s-page` declares a `breadcrumbActions` slot in @shopify/polaris-types, but the polaris-2.js
// build this app loads renders none of s-page's action slots — a child placed in one is dropped
// silently, which is how a required control goes missing without any error. So the back action
// is app-owned, above the page heading, and it is a genuine <a href> with no competing onClick:
// App Bridge intercepts the native click and dispatches "shopify:navigate", which AppProvider
// turns into the real navigation. A react-router <Link> preventDefaults that click and performs
// its own transition, which in an embedded app never updates the URL at all.
//
// It always carries the current query string, because dropping it is how an embedded page loses
// its session context — SettingsBreadcrumb.tsx did exactly that.
import { useLocation } from "react-router";

import styles from "./back-link.module.css";
import { appContextSearch } from "./appContextSearch";

export function BackLink({ to, label }: { to: string; label: string }) {
  const location = useLocation();

  return (
    <a className={styles.backLink} href={`${to}${appContextSearch(location.search)}`}>
      <span className={styles.chevron} aria-hidden="true">
        ‹
      </span>
      {label}
    </a>
  );
}
