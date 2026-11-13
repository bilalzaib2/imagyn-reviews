// The one in-app link.
//
// Today the app navigates four different ways — a bare <a href>, LinkButton's <Link>, a
// <button> that calls window.location.assign (topLevelNavigate.ts), and ad-hoc navigate()
// calls — and several of those drop the embedded-context query string. AppLink exists so that
// "how does this app link to its own pages" has exactly one answer, written in one place.
//
// WHAT IT GUARANTEES
//
// 1. The embedded-context query string always travels. Shopify Admin puts host, shop,
//    embedded, id_token and friends on the iframe URL as query parameters; a link to a bare
//    "/app/reviews" silently drops them. AppLink appends the current location.search to every
//    destination, and merges it correctly when the destination already has a query of its own
//    (a deep link such as "/app/reviews?status=PENDING").
// 2. It renders a real <a href>, so a modified click (new tab, new window) behaves as the
//    browser intends, and assistive technology announces a link as a link.
//
// WHAT IT DOES NOT YET SETTLE
//
// Whether a plain anchor click is reliably turned into a client-side transition inside the
// embedded iframe. WorkspaceTabs.tsx records that it is; app.settings.tsx records a case where
// it was not. Those two notes contradict each other and can only be reconciled by
// instrumenting a click in a real Shopify admin. Until that has been done, AppLink is not
// swapped into existing screens: each screen adopts it when it is rebuilt, and if the answer
// turns out to be "intercept the click", that change is made here, once.
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { useLocation } from "react-router";

interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  /** An in-app path, optionally with its own query string and hash. */
  to: string;
  children: ReactNode;
}

/** Merges the embedded-context query string into an in-app destination. The destination's own
 *  parameters win on a clash: a link that says status=PENDING means it, whatever the current
 *  page's query happens to contain. Exported for callers that need the href itself (a
 *  redirect target, a fetcher action) rather than an element. */
export function withAppContext(to: string, contextSearch: string): string {
  const hashIndex = to.indexOf("#");
  const hash = hashIndex === -1 ? "" : to.slice(hashIndex);
  const withoutHash = hashIndex === -1 ? to : to.slice(0, hashIndex);

  const queryIndex = withoutHash.indexOf("?");
  const path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const ownQuery = queryIndex === -1 ? "" : withoutHash.slice(queryIndex + 1);

  const merged = new URLSearchParams(contextSearch);
  for (const [key, value] of new URLSearchParams(ownQuery)) {
    merged.set(key, value);
  }

  const query = merged.toString();
  return `${path}${query ? `?${query}` : ""}${hash}`;
}

export function AppLink({ to, children, ...anchorProps }: AppLinkProps) {
  const location = useLocation();

  return (
    <a {...anchorProps} href={withAppContext(to, location.search)}>
      {children}
    </a>
  );
}
