// What the /app/* error boundary does with a thrown Response.
//
// Shopify's auth library answers some requests with a page of <script> tags rather than data:
// the bounce page, the exit-iframe page and every redirect(url, { target: "_top" }) on an
// embedded GET all throw a status-200 Response whose body is App Bridge's script. On a full
// document load that body is server-rendered into the page and runs. During a client-side
// navigation or fetch it arrives as route-error data instead, and boundary.error() writes it in
// with innerHTML — where scripts never run — so the merchant was left looking at a blank screen
// (or, with no boundary to catch it, a bare "200"). A 401 is the same story for an expired
// session token.
//
// Both are fixed by loading the same URL as a real document, which authenticates afresh. Any
// other status is a genuine failure and gets an honest page, never raw response text.

export type RouteErrorRecovery = "shopify" | "reload" | "page";

/** Statuses that a fresh document load resolves on its own. */
const RELOADABLE_STATUSES = new Set([200, 401]);

/** A second reload of the same URL within this window means reloading is not helping. */
export const RELOAD_LOOP_WINDOW_MS = 10_000;

export function routeErrorRecovery({
  status,
  afterHydration,
  lastReload,
  url,
  now,
}: {
  status: number;
  /** True when the error happened after the app had already rendered in the browser. */
  afterHydration: boolean;
  /** The URL and time of this boundary's last automatic reload, if any. */
  lastReload: { url: string; at: number } | null;
  url: string;
  now: number;
}): RouteErrorRecovery {
  // An error in the first document render: the server already rendered Shopify's response
  // into the HTML, so its scripts ran. Re-rendering the same markup keeps hydration intact.
  if (!afterHydration) return "shopify";

  if (!RELOADABLE_STATUSES.has(status)) return "page";

  const reloadedRecently = lastReload !== null && lastReload.url === url && now - lastReload.at < RELOAD_LOOP_WINDOW_MS;
  return reloadedRecently ? "page" : "reload";
}

/** The heading and sentence for the honest error page. */
export function routeErrorCopy(status: number | null): { title: string; message: string } {
  if (status === 404) {
    return {
      title: "This page doesn't exist",
      message: "The link may be out of date. Everything else in Imagyn Reviews is where you left it.",
    };
  }
  return {
    title: "Something went wrong",
    message: "Imagyn Reviews couldn't load this page. This is usually temporary, so reloading normally fixes it.",
  };
}
