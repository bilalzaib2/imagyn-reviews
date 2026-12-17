import { useEffect, useState, type MouseEvent } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import {
  Outlet,
  isRouteErrorResponse,
  redirect,
  useLoaderData,
  useLocation,
  useNavigate,
  useNavigation,
  useRouteError,
} from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { AppProvider as PolarisAppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";

import { authenticateAdminDeduped } from "../services/auth-dedupe.server";
import { getOrCreateStore } from "../services/store.server";
import { ensureDevelopmentStoreFlag, getBillingSnapshot } from "../services/billing/billing.server";
import { ensureShopContactEmail } from "../services/shopContactEmail.server";
import { ensureShopBrandLogo } from "../services/shopBrandLogo.server";
import { isRedesignEnabledForShop } from "../services/redesignFlag.server";
import { AppNav } from "../components/ui/AppNav";
import { appContextSearch } from "../components/ui/appContextSearch";
import { FloatingHelp } from "../components/ui/FloatingHelp";
import { routeErrorCopy, routeErrorRecovery } from "../components/ui/routeErrorRecovery";
import styles from "../styles/app.shell.module.css";

// The billing page must stay reachable even for a store with no access — otherwise a
// gated-out merchant could never reach the page that lets them fix that. This is the only
// route exempted; every other /app/* route goes through the gate below.
const BILLING_PATH = "/app/billing";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticateAdminDeduped(request);

  // Resolved once for the whole shell: the access gate below needs it on every route except
  // billing, and the support widget needs the store's name/plan on every route including
  // billing. app.billing.tsx already calls getOrCreateStore itself, so hoisting this out of
  // the gate adds no query that page wasn't already making.
  const store = await getOrCreateStore(session.shop);

  // Keeps the merchant's public-facing contact email current so customer replies to review
  // emails reach them rather than Imagyn's shared inbox. Fire-and-forget: it must never delay
  // or break a page load, and the scheduler reads the persisted value, not this call.
  // Same fire-and-forget posture as the contact-email sync below: both are TTL-cached, both
  // degrade internally, and neither may delay or break a page load. This one is what gives a
  // merchant's emails their real logo without them uploading anything — see
  // shopBrandLogo.server.ts.
  void ensureShopBrandLogo({ ...store, domain: store.domain || session.shop }).catch(() => {
    // ensureShopBrandLogo already degrades internally; this guards the floating promise.
  });

  void ensureShopContactEmail(admin, store).catch(() => {
    // ensureShopContactEmail already degrades internally; this guards the floating promise.
  });

  const url = new URL(request.url);
  if (url.pathname !== BILLING_PATH) {
    const isDevelopmentStore = await ensureDevelopmentStoreFlag(admin, store);
    const snapshot = getBillingSnapshot({ ...store, isDevelopmentStore });

    if (!snapshot.hasAccess) {
      throw redirect(`${BILLING_PATH}${url.search}`);
    }
  }

  return {
    // eslint-disable-next-line no-undef
    apiKey: process.env.SHOPIFY_API_KEY || "",
    // Shown in the support panel so a merchant can see which store they're writing about.
    // The shop domain and plan are deliberately NOT sent to the client any more: the support
    // email resolves both server-side from the authenticated session (see app.support.tsx),
    // so there is no reason to ship them into the page.
    storeName: store.name,
    // Resolved here, once, from an environment allow-list rather than per screen: the
    // navigation and the screens it points at have to agree about which version of the app a
    // merchant is in, and a flag read in two places is a flag that can disagree with itself.
    // Off for every store unless REDESIGN_SHOPS names it.
    redesign: isRedesignEnabledForShop(session.shop),
  };
};

// Set once the shell has rendered in the browser. The error boundary reads it to tell an error in
// the first document render (Shopify's response is already in the HTML) from one that happened
// during a later client-side navigation (it is not). Module state, so it survives the shell
// unmounting when the boundary takes over.
let shellHydrated = false;
const LAST_RELOAD_KEY = "imagyn:error-reload";

export default function App() {
  const { apiKey, storeName, redesign } = useLoaderData<typeof loader>();
  useEffect(() => {
    shellHydrated = true;
  }, []);
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const isNavigating = navigation.state !== "idle";
  const appContextQuery = location.search;

  // The legacy NavMenu renders real <a> elements for Shopify Admin's own sidebar chrome.
  // Left-clicking one should always resolve as a React Router SPA transition (so it carries a
  // session-token header) rather than a full document request; modified clicks (new tab, etc.)
  // still fall through to the browser's native anchor behavior via href.
  //
  // The rebuilt nav needs none of this: `s-link` performs the transition itself. See
  // components/ui/AppNav.tsx.
  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(`${path}${appContextQuery}`);
  };

  return (
    <AppProvider apiKey={apiKey}>
      {/* The rebuilt nav carries only Shopify's own parameters between screens. The full query
          string took one screen's filters to the next — Reviews' status=PENDING made Requests
          look empty in the real admin. The legacy nav is left exactly as it shipped. */}
      <AppNav
        search={redesign ? appContextSearch(appContextQuery) : appContextQuery}
        next={redesign}
        onLegacyNavClick={handleNavClick}
      />
      {/* Polaris React is still mounted for every screen that has not been rebuilt yet. It and
          the Polaris web components loaded by AppProvider coexist deliberately and
          temporarily; docs/POLARIS_MIGRATION.md records how this provider comes out. */}
      <PolarisAppProvider i18n={enTranslations}>
        {isNavigating ? <div className={styles.navProgress} aria-hidden="true" /> : null}
        <Outlet />
        <FloatingHelp storeName={storeName} />
      </PolarisAppProvider>
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included
// in the response — boundary.error handles exactly that case (a thrown Response, e.g. Shopify's
// own re-auth redirect) on the first document render, where its scripts are server-rendered and
// run. A thrown Response during a later client-side navigation is different: written in with
// innerHTML its scripts never run, which is what left merchants on a blank page. That case
// reloads the URL as a real document instead (routeErrorRecovery.ts). Any other thrown value,
// or a status a reload would not fix, gets an honest page with a working reload rather than a
// blank screen or raw response text.
export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : null;
  const [recovery] = useState(() => {
    if (status === null) return "page" as const;
    if (typeof window === "undefined") return "shopify" as const;
    let lastReload: { url: string; at: number } | null = null;
    try {
      lastReload = JSON.parse(window.sessionStorage.getItem(LAST_RELOAD_KEY) ?? "null");
    } catch {
      lastReload = null;
    }
    return routeErrorRecovery({
      status,
      afterHydration: shellHydrated,
      lastReload,
      url: window.location.href,
      now: Date.now(),
    });
  });

  useEffect(() => {
    if (recovery !== "reload") return;
    try {
      window.sessionStorage.setItem(LAST_RELOAD_KEY, JSON.stringify({ url: window.location.href, at: Date.now() }));
    } catch {
      // Without storage the loop guard is off; one reload still happens.
    }
    window.location.reload();
  }, [recovery]);

  if (recovery === "shopify" && isRouteErrorResponse(error)) {
    return boundary.error(error);
  }

  const copy = routeErrorCopy(status);
  return (
    <div className={styles.errorPage}>
      <div className={styles.errorCard} role={recovery === "reload" ? "status" : undefined}>
        {recovery === "reload" ? (
          <p className={styles.errorMessage}>Reloading…</p>
        ) : (
          <>
            <h1 className={styles.errorTitle}>{copy.title}</h1>
            <p className={styles.errorMessage}>{copy.message}</p>
            <button type="button" className={styles.errorReload} onClick={() => window.location.reload()}>
              Reload
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
