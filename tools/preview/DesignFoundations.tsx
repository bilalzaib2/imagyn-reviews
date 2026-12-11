// Design foundations sheet — harness only, never shipped to a merchant.
//
// The one place to look at the tokens, the star treatments, the workspace tabs and the widget
// artwork together, at the sizes they are really used at, before any screen is rebuilt on
// top of them. Swatch values are read back from the live custom properties rather than
// repeated here, so this sheet cannot disagree with design-system.css.
import { useEffect, useState } from "react";

import { StarRating } from "../../app/components/reviews/StarRating";
import { WorkspaceTabs } from "../../app/components/ui/WorkspaceTabs";
import { WIDGET_ARTWORK } from "../../app/components/widgets/artwork";
import styles from "./design-foundations.module.css";

const PRODUCT_TOKENS: Array<{ name: string; role: string }> = [
  { name: "--color-background", role: "Page background" },
  { name: "--color-surface", role: "Surface" },
  { name: "--color-surface-muted", role: "Subtle surface" },
  { name: "--color-border", role: "Border" },
  { name: "--color-text", role: "Primary text" },
  { name: "--color-text-muted", role: "Secondary text" },
  { name: "--color-brand", role: "Forest" },
  { name: "--color-brand-strong", role: "Forest hover" },
  { name: "--color-brand-soft", role: "Soft green tint" },
  { name: "--color-star", role: "Star on light" },
];

const ART_TOKENS: Array<{ name: string; role: string }> = [
  { name: "--art-forest", role: "Forest" },
  { name: "--art-teal", role: "Rich teal" },
  { name: "--art-sage", role: "Sage" },
  { name: "--art-mint", role: "Mint" },
  { name: "--art-fresh-mint", role: "Fresh mint" },
  { name: "--art-pale-green", role: "Pale green" },
  { name: "--art-fog", role: "Fog gray" },
  { name: "--art-ivory", role: "Warm ivory" },
  { name: "--art-gold", role: "Muted gold" },
];

/** The ten supported widgets, by theme-extension block handle. Names and one-line
 *  descriptions here are sample card copy for judging the artwork in context. */
const CATALOG: Array<{ handle: string; name: string; text: string }> = [
  { handle: "star_rating", name: "Product Reviews", text: "Ratings, the review list and a review form on product pages." },
  { handle: "rating_badge", name: "Rating Badge", text: "Stars and review count beside the product title." },
  { handle: "collection_rating_badges", name: "Collection Badges", text: "A rating under every product in a collection." },
  { handle: "review_carousel", name: "Review Carousel", text: "Featured reviews on a sliding track, with photos." },
  { handle: "video_reviews_carousel", name: "Video Carousel", text: "Customer videos in a swipeable reel." },
  { handle: "store_reviews", name: "Reviews Summary", text: "Your store's overall rating and breakdown." },
  { handle: "floating_reviews", name: "Floating Reviews", text: "A tab on every page that opens your reviews." },
  { handle: "trust_badge", name: "Trust Badge", text: "A seal showing your reviews are verified." },
  { handle: "ai_review_summary", name: "AI Review Summary", text: "What customers say about a product, in one paragraph." },
  { handle: "store_ai_summary", name: "Store AI Summary", text: "What customers praise and what they would change." },
];

/** The widths a catalog card's artwork is really shown at: three-up, two-up, and a phone. */
const ARTWORK_WIDTHS = [340, 280, 358];

function Swatches({ tokens }: { tokens: Array<{ name: string; role: string }> }) {
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    const computed = getComputedStyle(document.documentElement);
    setValues(Object.fromEntries(tokens.map((token) => [token.name, computed.getPropertyValue(token.name).trim()])));
  }, [tokens]);

  return (
    <ul className={styles.swatches}>
      {tokens.map((token) => (
        <li key={token.name} className={styles.swatch}>
          <span className={styles.chip} style={{ background: `var(${token.name})` }} />
          <span className={styles.swatchRole}>{token.role}</span>
          <code className={styles.swatchValue}>{values[token.name] ?? ""}</code>
          <code className={styles.swatchName}>{token.name}</code>
        </li>
      ))}
    </ul>
  );
}

export default function DesignFoundations() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Design foundations</h1>
        <p className={styles.lede}>
          Tokens, shared components and widget artwork, at real sizes. Review harness only.
        </p>
      </header>

      <section className={styles.section}>
        <h2 className={styles.heading}>Product palette</h2>
        <p className={styles.note}>Operational screens. Forest marks what the app owns; controls stay Shopify&rsquo;s.</p>
        <Swatches tokens={PRODUCT_TOKENS} />
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Artwork palette</h2>
        <p className={styles.note}>Widget artwork and brand surfaces only. Sage, fresh mint and gold are fills on light grounds, never text.</p>
        <Swatches tokens={ART_TOKENS} />
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Star ratings</h2>
        <p className={styles.note}>Filled and unfilled differ by shape. Every rating also carries its number.</p>
        <div className={styles.starGrid}>
          <div className={`${styles.starCell} ${styles.onSurface}`}>
            <StarRating value={4} tone="rating" />
            <span className={styles.starValue}>4.0</span>
            <span className={styles.starLabel}>Surface</span>
          </div>
          <div className={`${styles.starCell} ${styles.onBackground}`}>
            <StarRating value={3} tone="rating" />
            <span className={styles.starValue}>3.0</span>
            <span className={styles.starLabel}>Page background</span>
          </div>
          <div className={`${styles.starCell} ${styles.onMuted}`}>
            <StarRating value={5} tone="rating" />
            <span className={styles.starValue}>5.0</span>
            <span className={styles.starLabel}>Subtle surface</span>
          </div>
          <div className={`${styles.starCell} ${styles.onTint}`}>
            <StarRating value={2} tone="rating" />
            <span className={styles.starValue}>2.0</span>
            <span className={styles.starLabel}>Soft green tint</span>
          </div>
          <div className={`${styles.starCell} ${styles.onForest}`}>
            <StarRating value={4} tone="onForest" />
            <span className={styles.starValue}>4.0</span>
            <span className={styles.starLabel}>Forest</span>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.heading}>Workspace tabs</h2>
        <p className={styles.note}>One level, real links, the active section marked in forest.</p>
        <div className={styles.panel}>
          <WorkspaceTabs
            ariaLabel="Reviews workspace sample"
            currentPath="/app/reviews"
            tabs={[
              { label: "Reviews", to: "/app/reviews", count: 169 },
              { label: "Questions", to: "/app/questions", count: 3 },
              { label: "Products", to: "/app/products" },
            ]}
          />
        </div>
      </section>

      <section className={styles.section} id="artwork">
        <h2 className={styles.heading}>Widget artwork</h2>
        <p className={styles.note}>
          All ten supported widgets, at three-up, two-up and phone card widths. Showcase artwork only: it does not
          respond to settings and is not a preview.
        </p>
        {ARTWORK_WIDTHS.map((width) => (
          <div key={width} className={styles.artworkRow} id={`artwork-${width}`}>
            <span className={styles.artworkWidth}>{width}px</span>
            <div className={styles.artworkPair}>
              {CATALOG.map((widget) => {
                const Artwork = WIDGET_ARTWORK[widget.handle];

                return (
                  <figure key={widget.handle} className={styles.catalogCard} style={{ width }}>
                    <Artwork />
                    <figcaption className={styles.catalogCopy}>
                      <span className={styles.catalogName}>{widget.name}</span>
                      <span className={styles.catalogText}>{widget.text}</span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
