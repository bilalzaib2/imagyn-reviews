// One way to show a toast: App Bridge's own, rendered by Shopify Admin outside the iframe.
//
// Every screen currently wraps itself in a Polaris <Frame> for the sole purpose of hosting a
// <Toast>, and three route stylesheets then carry a workaround for the extra viewport of
// height that Frame adds. shopify.toast needs none of it — and the toast appears in the
// admin's own toast position rather than this app's corner of the page.
import { getShopify } from "./appBridge";

interface ToastOptions {
  /** Styles the toast as a failure. Use for a save or send that did not happen. */
  isError?: boolean;
  /** Milliseconds on screen. Shopify's default is 5000. */
  duration?: number;
}

/**
 * Shows a toast. Returns false when App Bridge is not available (server render, the design
 * harness, a script that has not loaded yet) so a caller that must confirm an outcome can fall
 * back to an inline message instead of assuming the merchant saw one.
 */
export function showToast(message: string, options: ToastOptions = {}): boolean {
  const toast = getShopify()?.toast;
  if (typeof toast?.show !== "function") return false;

  toast.show(message, options);
  return true;
}
