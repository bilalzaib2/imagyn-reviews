// The one place this app reaches for the App Bridge global.
//
// App Bridge arrives as a CDN script tag rendered by app.tsx's AppProvider, so `window.shopify`
// is absent during server render, absent in the design harness, and briefly absent in a real
// admin on a slow network. Every adapter that needs it — the save bar, toasts, the loading
// indicator — needs the same guard, and the guard has a history: getting it wrong once took
// whole screens to their error boundary, and getting the *hydration* half of it wrong once
// cost the stylesheet. Both lessons live here rather than in each caller.
//
// @shopify/app-bridge-react's useAppBridge() is still the right hook once the global exists;
// what it cannot do is tell you whether that moment has arrived.
import { useEffect, useState } from "react";

/** The subset of the App Bridge global this app actually calls. */
interface ShopifyGlobal {
  toast?: { show: (message: string, options?: { isError?: boolean; duration?: number }) => string };
  loading?: (isLoading: boolean) => void;
}

/**
 * The App Bridge global, or null when it is not available.
 *
 * Read directly rather than through useAppBridge(), which throws synchronously when the global
 * is missing — and an error thrown in a component body takes the whole route to its error
 * boundary. A caller that cannot do its job without App Bridge should degrade; it should never
 * be the reason a merchant sees a stack trace instead of their reviews.
 */
export function getShopify(): ShopifyGlobal | null {
  if (typeof window === "undefined") return null;
  return (window as { shopify?: ShopifyGlobal }).shopify ?? null;
}

/**
 * True once App Bridge's CDN script has actually executed.
 *
 * Deliberately false on the first render, never seeded from `window.shopify`. Seeding it made
 * the first client render disagree with the server (which has no `window` and renders nothing),
 * React reported a hydration mismatch and discarded the server DOM — and in development that
 * drops React Router's single critical-CSS node, leaving the screen as unstyled HTML. Measured
 * on verveonline: two screens came back at 0 CSS rules. Deferring to an effect costs one tick
 * and keeps the first paint matching the server exactly.
 */
export function useAppBridgeReady(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready || typeof window === "undefined") return;

    if ((window as { shopify?: unknown }).shopify) {
      setReady(true);
      return;
    }

    // Polled rather than awaited: App Bridge exposes no ready event, and the script typically
    // lands within a frame or two of hydration. Gives up after ~5s, by which point it is not
    // coming and the page is better off without a save bar than without a page.
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if ((window as { shopify?: unknown }).shopify) {
        setReady(true);
        window.clearInterval(timer);
      } else if (attempts > 50) {
        window.clearInterval(timer);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [ready]);

  return ready;
}

/**
 * Shows or hides Shopify Admin's own loading indicator, in the admin chrome above this app's
 * iframe. Returns false when App Bridge is unavailable, so a caller can tell "the merchant can
 * see that something is happening" apart from "nothing was shown".
 *
 * Use it for work a merchant started that outlives a single render — never as a substitute for
 * a disabled button or a skeleton inside the page, which say *where* the work is happening.
 */
export function setGlobalLoading(isLoading: boolean): boolean {
  const shopify = getShopify();
  if (typeof shopify?.loading !== "function") return false;

  shopify.loading(isLoading);
  return true;
}
