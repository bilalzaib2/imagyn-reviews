// The URL a debounced search box should navigate to, or null when it should not navigate.
//
// Reviews and Products keep their search term in the query string and push it there from a
// debounced effect. That effect also runs once on mount, 280ms after hydration, when the box
// still holds exactly what the URL already says. Navigating then is not a no-op: React Router
// re-runs the route loader, the list swaps to its loading skeleton for the round trip, and a
// merchant's first click lands on a skeleton row and does nothing. It also dropped any cursor a
// deep link carried. Navigating only when the term really changed removes all of that.
export function searchParamsForSearch(current: URLSearchParams, input: string): URLSearchParams | null {
  const trimmed = input.trim();
  if (trimmed === (current.get("search") ?? "").trim()) return null;

  const next = new URLSearchParams(current);
  if (trimmed) next.set("search", trimmed);
  else next.delete("search");
  // A new term starts again from page 1.
  next.delete("cursor");
  next.delete("history");
  return next;
}
