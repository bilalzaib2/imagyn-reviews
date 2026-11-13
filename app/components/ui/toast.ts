// One way to show a toast: App Bridge's own, rendered by Shopify Admin outside the iframe.
//
// Every screen currently wraps itself in a Polaris <Frame> for the sole purpose of hosting a
// <Toast>, and three route stylesheets then carry a workaround for the extra viewport of
// height that Frame adds. shopify.toast needs neither. Screens move to this as they are
// rebuilt; nothing is switched over here.
//
// Reads window.shopify directly rather than through useAppBridge(), for the reason
// AppReviewPrompt.tsx documents: that hook throws if the App Bridge script has not finished
// executing, and a toast that fails to appear is a far better outcome than a crashed page.

interface ToastOptions {
  /** Styles the toast as a failure. Use for a save or send that did not happen. */
  isError?: boolean;
  /** Milliseconds on screen. Shopify's default is 5000. */
  duration?: number;
}

interface ShopifyToastApi {
  show: (message: string, options?: ToastOptions) => string;
}

function getToastApi(): ShopifyToastApi | null {
  if (typeof window === "undefined") return null;
  const shopify = (window as unknown as { shopify?: { toast?: Partial<ShopifyToastApi> } }).shopify;
  return typeof shopify?.toast?.show === "function" ? (shopify.toast as ShopifyToastApi) : null;
}

/** Shows a toast. Returns false when App Bridge is not available (server render, the design
 *  harness, a script that has not loaded yet) so a caller that must confirm an outcome can
 *  fall back to an inline message instead of assuming the merchant saw one. */
export function showToast(message: string, options: ToastOptions = {}): boolean {
  const toast = getToastApi();
  if (!toast) return false;

  toast.show(message, options);
  return true;
}
