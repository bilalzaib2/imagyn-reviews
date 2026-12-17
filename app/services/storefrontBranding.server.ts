// "Powered by Imagyn Reviews" — the small attribution badge under the storefront widgets.
//
// Who sees it:
//   - A merchant's explicit choice wins: "show" always shows it; "hide" hides it, but only on a
//     plan that can remove Imagyn's branding (canUseCustomBranding, the same entitlement as the
//     email footer). A store that hid it on Pro and moved to Free shows it again.
//   - With no choice saved ("default"), a store installed on or after POWERED_BY_DEFAULT_FROM
//     shows it and an older store does not, so the badge never appears on a storefront that
//     was live before it existed without the merchant asking for it.
//
// The choice lives in the store-wide storefront-widgets row (storefrontWidgets.shared.ts), so
// no migration is needed and saving Brand Studio's tokens can never drop it.
import { toPlanId } from "./billing/billing.server";
import { getPermissions } from "./permissions";
import type { BrandingCustomization } from "./storefrontWidgets.shared";

export const POWERED_BY_DEFAULT_FROM = new Date("2026-12-18T00:00:00.000Z");

export function resolvePoweredBy({
  preference,
  canHide,
  storeCreatedAt,
}: {
  preference: BrandingCustomization["poweredBy"];
  canHide: boolean;
  storeCreatedAt: Date | null | undefined;
}): boolean {
  if (preference === "show") return true;
  if (preference === "hide") return !canHide;
  // No usable install date reads as an older store: the badge is never added by guesswork.
  const installedAt = storeCreatedAt instanceof Date ? storeCreatedAt.getTime() : Number.NaN;
  return Number.isFinite(installedAt) && installedAt >= POWERED_BY_DEFAULT_FROM.getTime();
}

/** Whether a store's storefront widgets show the badge, from data the endpoints already hold. */
export function storefrontShowsPoweredBy(
  store: { plan?: string | null; createdAt?: Date | null },
  branding: BrandingCustomization | undefined,
): boolean {
  return resolvePoweredBy({
    preference: branding?.poweredBy ?? "default",
    canHide: getPermissions(toPlanId(store.plan ?? "starter")).canUseCustomBranding,
    storeCreatedAt: store.createdAt,
  });
}
