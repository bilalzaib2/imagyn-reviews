// Per-store switch for the rebuilt admin screens.
//
// NOT WIRED TO ANYTHING YET. No route reads this; it exists so that the first rebuilt screen
// has a tested switch to stand behind instead of inventing one under pressure.
//
// The switch is an environment variable rather than a database column on purpose: turning a
// screen on for one store must not need a migration, and turning it off again must be a
// config change that takes effect on the next request.
//
//   REDESIGN_SHOPS=""                                   off for everyone (the default)
//   REDESIGN_SHOPS="verveonline.myshopify.com"          on for that store only
//   REDESIGN_SHOPS="a.myshopify.com, b.myshopify.com"   on for both
//   REDESIGN_SHOPS="*"                                  on for everyone
//
// Unset, empty or unparseable all mean OFF. A merchant should only ever see a rebuilt screen
// because someone deliberately listed their shop.

/** Lower-cased, trimmed shop domains from the allow-list. */
function parseAllowList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isRedesignEnabledForShop(
  shop: string | null | undefined,
  // eslint-disable-next-line no-undef
  allowList: string | undefined = process.env.REDESIGN_SHOPS,
): boolean {
  const allowed = parseAllowList(allowList);
  if (allowed.has("*")) return true;
  if (!shop) return false;

  return allowed.has(shop.trim().toLowerCase());
}
