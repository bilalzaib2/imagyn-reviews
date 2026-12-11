import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import { getOrCreateStore } from "../services/store.server";
import { getTrustCertification } from "../services/trustCertification.server";
import { getStorePermissions } from "../services/permissions";
import {
  getStorefrontWidgetCustomization,
  saveStorefrontWidgetCustomization,
} from "../services/widget.server";
import {
  StorefrontWidgetsScreen,
  type StorefrontWidgetsScreenData,
} from "../components/widgets/StorefrontWidgetsScreen";

// /app/widgets/storefront — the trailing underscore keeps this out of app.widgets.tsx's layout,
// which renders no <Outlet/> (same as app.widgets_.carousel.tsx).

export const loader = async ({ request }: LoaderFunctionArgs): Promise<StorefrontWidgetsScreenData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const [customization, trust, permissions] = await Promise.all([
    getStorefrontWidgetCustomization(store.id),
    getTrustCertification(store.id),
    getStorePermissions(store.id),
  ]);

  return {
    customization,
    certified: trust?.status === "certified" && !trust.paused,
    canUseVideoReviewsCarousel: permissions.canUseVideoReviewsCarousel,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const formData = await request.formData();

  let input: unknown;
  try {
    input = JSON.parse(String(formData.get("customization") ?? "{}"));
  } catch {
    return { ok: false, error: "The settings could not be read. Reload the page and try again." };
  }

  // Normalized inside: an out-of-range value or a malformed colour is clamped, never stored.
  const customization = await saveStorefrontWidgetCustomization(store.id, input);
  return { ok: true, customization };
};

export default function StorefrontWidgetsRoute() {
  return <StorefrontWidgetsScreen />;
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
