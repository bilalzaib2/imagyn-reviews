// Per-block theme status from App Bridge (`shopify.app.extensions()`), for the Widgets screen.
// Same rules as ThemeBlockStatus.tsx: read window.shopify directly (useAppBridge throws before
// the script has loaded), and treat "could not read" as no answer, never as "not installed".
import { useEffect, useState } from "react";

import { themeBlockStatuses, type ThemeBlockPlacement } from "../../services/themeExtensionStatus.shared";

function getExtensionsApi(): (() => Promise<unknown>) | null {
  if (typeof window === "undefined") return null;
  const shopify = (window as unknown as { shopify?: { app?: { extensions?: () => Promise<unknown> } } }).shopify;
  return typeof shopify?.app?.extensions === "function" ? shopify.app.extensions.bind(shopify.app) : null;
}

/** Block handle -> status and placements, or null until (and unless) App Bridge answers. */
export function useThemeBlockStatuses(): Record<string, ThemeBlockPlacement> | null {
  const [statuses, setStatuses] = useState<Record<string, ThemeBlockPlacement> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const extensions = getExtensionsApi();
    if (!extensions) return;

    extensions()
      .then((result) => {
        const parsed = themeBlockStatuses(result);
        if (!cancelled && Object.keys(parsed).length > 0) setStatuses(parsed);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  return statuses;
}
