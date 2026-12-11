import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";
import { Button } from "../../components/ui/Button";
import { EntryShowcase } from "./EntryShowcase";
import { FramedRecoveryPage } from "./FramedRecovery";
import { hasShopifyContext, isFramedWithoutShopifyContext } from "../../services/framedRequest.server";

import styles from "./styles.module.css";

// Where this page sends a visitor who is not a merchant yet, or who wants the full story.
// The marketing site is a separate deployment (reviews.imagyn.co); this page is only the door
// into the app, and says so rather than trying to be a second homepage.
const MARKETING_URL = "https://reviews.imagyn.co";
const APP_STORE_URL = "https://apps.shopify.com/imagyn-reviews";

export const meta: MetaFunction = () => [
  { title: "Imagyn Reviews · Merchant sign in" },
  {
    name: "description",
    content:
      "Sign in to Imagyn Reviews to collect, moderate and showcase product reviews on your Shopify store.",
  },
  // The marketing site is the page to index for the product; this one is a sign-in door.
  { tagName: "link", rel: "canonical", href: "https://app.imagyn.co/" },
  { property: "og:title", content: "Imagyn Reviews · Merchant sign in" },
  { property: "og:type", content: "website" },
  { property: "og:url", content: "https://app.imagyn.co/" },
];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  // Shopify Admin's embedded navigation doesn't always include `shop` — a plain `host`
  // (or `embedded=1`, on internal Admin-to-Admin transitions) is just as reliable a signal
  // that this request originated inside Shopify Admin. These, plus `id_token`, are the
  // params the SDK itself treats as authoritative for embedded context (see
  // ensureAppIsEmbeddedIfRequired / validateShopAndHostParams in
  // @shopify/shopify-app-react-router — our distribution is AppStore, so both of those run
  // on every /app/* authenticate.admin() call). Checking only `shop` here let some embedded,
  // already-authenticated loads fall through to the standalone login form instead of
  // handing off to `/app`, which is the SDK's own — and far more robust — session
  // resolution (it can recover a missing `shop`/`host` via the App Bridge bounce page).
  // `id_token` is included for the same reason: a reload that carries a fresh session token
  // but, for whatever reason, not `shop`/`host`/`embedded` in that exact request is still
  // unambiguously an embedded-context request, not an organic standalone visit — and without
  // this, that combination fell through to this route's own login form instead of `/app`.
  if (hasShopifyContext(url)) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  // Inside the admin iframe with no Shopify context: never the sign-in form (see
  // framedRequest.server.ts). Standalone visits are unchanged.
  const framed = isFramedWithoutShopifyContext(request);

  return { showForm: Boolean(login) && !framed, framed };
};

export default function App() {
  const { showForm, framed } = useLoaderData<typeof loader>();

  if (framed) return <FramedRecoveryPage />;

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        {/* ?v=2 cache-busts this specific path — public/assets/ is served with a
            year-long immutable Cache-Control (correct for content-hashed build output,
            wrong for a static filename whose content can change), so a same-path asset
            swap alone won't reach a browser that already cached the old file. Bump the
            version on any future content change to this file. */}
        <img
          className={styles.logo}
          src="/assets/imagyn-app-logo.svg?v=2"
          alt="Imagyn Reviews"
          width="88"
          height="20"
        />
        <nav className={styles.topnav} aria-label="Imagyn Reviews website">
          <a className={styles.topnavLink} href={`${MARKETING_URL}/widgets`}>
            Widgets
          </a>
          <a className={styles.topnavLink} href={`${MARKETING_URL}/pricing`}>
            Pricing
          </a>
          <a className={styles.topnavLink} href={`${MARKETING_URL}/support`}>
            Support
          </a>
        </nav>
      </header>

      <main className={styles.hero}>
        <div className={styles.left}>
          <div className={styles.copy}>
            <p className={styles.eyebrow}>Merchant sign in</p>
            <h1 className={styles.heading}>Turn customer feedback into proof.</h1>
            <p className={styles.description}>
              Sign in to collect, moderate, and showcase reviews that make your store more
              trustworthy.
            </p>
          </div>

          {showForm && (
            <div className={styles.loginCard}>
              <Form className={styles.form} method="post" action="/auth/login">
                <label className={styles.label}>
                  <span className={styles.labelText}>Shop domain</span>
                  <input
                    className={styles.input}
                    type="text"
                    name="shop"
                    placeholder="my-shop-domain.myshopify.com"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-describedby="shop-domain-hint"
                  />
                </label>
                <Button type="submit" variant="primary" fullWidth>
                  Log in
                </Button>
                <p className={styles.hint} id="shop-domain-hint">
                  You will continue in Shopify to confirm it is you.
                </p>
              </Form>
            </div>
          )}

          <ul className={styles.doors}>
            <li>
              <a className={styles.door} href={APP_STORE_URL}>
                <span>
                  <span className={styles.doorTitle}>New to Imagyn Reviews?</span>
                  <span className={styles.doorNote}>Install it from the Shopify App Store. Free to start.</span>
                </span>
                <Arrow />
              </a>
            </li>
            <li>
              <a className={styles.door} href={MARKETING_URL}>
                <span>
                  <span className={styles.doorTitle}>See what it does</span>
                  <span className={styles.doorNote}>Widgets, pricing and guides at reviews.imagyn.co.</span>
                </span>
                <Arrow />
              </a>
            </li>
          </ul>
        </div>

        <div className={styles.right}>
          <EntryShowcase />
        </div>
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} Imagyn Reviews</span>
        <span className={styles.footerLinks}>
          <a href={`${MARKETING_URL}/privacy`}>Privacy</a>
          <a href={`${MARKETING_URL}/terms`}>Terms</a>
          <a href={`${MARKETING_URL}/support`}>Help</a>
        </span>
      </footer>
    </div>
  );
}

function Arrow() {
  return (
    <svg className={styles.doorArrow} width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2.5 7h9m0 0L8 3.5M11.5 7L8 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
