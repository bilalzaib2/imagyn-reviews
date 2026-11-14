// Which version of the app this merchant is in.
//
// Read from the shell route's loader (app/routes/app.tsx), which resolved it once from the
// environment allow-list in services/redesignFlag.server.ts. Screens read it from there rather
// than resolving it themselves, so the navigation and the screen it points at can never
// disagree about which app a merchant is looking at.
//
// Defaults to false — the legacy screen — whenever the shell's data is not available, which is
// the case in the design harness, where routes are mounted directly.
import { useRouteLoaderData } from "react-router";

/** The flat-routes id for app/routes/app.tsx, the shell every /app/* screen renders inside. */
const APP_SHELL_ROUTE_ID = "routes/app";

export function useRedesignEnabled(): boolean {
  const shell = useRouteLoaderData(APP_SHELL_ROUTE_ID) as { redesign?: boolean } | undefined;
  return shell?.redesign === true;
}
