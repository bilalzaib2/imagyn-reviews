import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import { getOrCreateStore } from "../services/store.server";
import { getStorePermissions } from "../services/permissions";
import { getProductReviewsSettings, saveProductReviewsSettings } from "../services/widget.server";
import { getProductReviewsPreviewData } from "../services/productReviewsPreview.server";
import { ProductReviewsScreen, type ProductReviewsScreenData } from "../components/widgets/ProductReviewsScreen";

// /app/widgets/product-reviews — Widgets → Product Reviews → Customize. The trailing underscore
// keeps this out of app.widgets.tsx's layout, which renders no <Outlet/>.

export const loader = async ({ request }: LoaderFunctionArgs): Promise<ProductReviewsScreenData> => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const [settings, permissions, preview] = await Promise.all([
    getProductReviewsSettings(store.id),
    getStorePermissions(store.id),
    getProductReviewsPreviewData(store.id, store.aiSummaryOnProductReviewsEnabled),
  ]);

  return { settings, canUseAdvancedLayout: permissions.canUseMultipleWidgetThemes, preview };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticateAdminDeduped(request);
  const store = await getOrCreateStore(session.shop);
  const formData = await request.formData();

  let input: unknown;
  try {
    input = JSON.parse(String(formData.get("settings") ?? "{}"));
  } catch {
    return { ok: false, error: "The settings could not be read. Reload the page and try again." };
  }

  // Normalized inside: unknown keys are dropped and out-of-range values clamped, never stored.
  const settings = await saveProductReviewsSettings(store.id, input);
  return { ok: true, settings };
};

export default function ProductReviewsRoute() {
  return <ProductReviewsScreen />;
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
