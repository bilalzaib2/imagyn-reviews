// Which version of the app this merchant is in.
//
// Read from the shell route's loader (app/routes/app.tsx), which resolved it once from the
// environment allow-list in services/redesignFlag.server.ts. Screens read it from there rather
// than resolving it themselves, so the navigation and the screen it points at can never
// disagree about which app a merchant is looking at.
//
// EVERY FAILURE HERE FAILS CLOSED
//
// A wrong answer in one direction shows a merchant a screen nobody has approved for them; in
// the other it shows them the screen they already had. So anything unexpected — no shell data,
// a renamed route id, a loader that stopped returning the field, a value that is not a boolean
// — resolves to the legacy screen. That is also what makes the design harness work without
// special-casing: no shell data there means legacy, which is correct.
import { useRouteLoaderData } from "react-router";

/** The flat-routes id for app/routes/app.tsx, the shell every /app/* screen renders inside. */
export const APP_SHELL_ROUTE_ID = "routes/app";

/**
 * Whether the shell's loader data turns the redesign on.
 *
 * Separate from the hook so the fail-closed behaviour can be tested directly, without a router.
 * Strict `=== true` rather than a truthiness check: a loader returning a string, a number or an
 * object must not be read as "on".
 */
export function redesignFromShellData(data: unknown): boolean {
  return (data as { redesign?: unknown } | undefined)?.redesign === true;
}

export function useRedesignEnabled(): boolean {
  return redesignFromShellData(useRouteLoaderData(APP_SHELL_ROUTE_ID));
}
