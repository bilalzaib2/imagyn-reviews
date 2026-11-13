// Showcase artwork for the AI Review Summary (block handle `ai_review_summary`, Pro).
//
// What the widget is: a short paragraph, shown on the product page, that says what a
// product's reviews add up to. So the piece shows exactly that — a readable summary card,
// with the reviews it was written from tucked behind it and the themes it found as chips.
//
// Deliberately no sparkle, no wand and no purple. The storefront design system already rules
// out "AI-flavoured" decoration on this widget; the artwork explains what it does instead of
// gesturing at how. And no percentages: the product stores a summary and a list of themes,
// not a score per theme, so the artwork does not draw one.
import { ArtworkFrame, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

export function AiReviewSummaryArtwork() {
  return (
    <ArtworkFrame ground="forest" glowAt={{ x: 214, y: 100 }}>
      {/* The reviews the summary was written from. */}
      <g transform="rotate(-9 60 76)">
        <rect x="-8" y="36" width="140" height="72" rx="12" className={styles.paperBackOnForest} />
        <ArtworkStars x={8} y={48} size={11} className={styles.starsOnForest} />
        <text x="8" y="82" fontSize="12.5" className={styles.textOnForestSoft}>So soft and warm</text>
      </g>
      <g transform="rotate(-3 60 160)">
        <rect x="-10" y="126" width="140" height="72" rx="12" className={styles.paperBackOnForest} />
        <ArtworkStars x={6} y={138} size={11} filled={4} className={styles.starsOnForest} />
        <text x="6" y="172" fontSize="12.5" className={styles.textOnForestSoft}>Runs a bit small</text>
      </g>

      {/* The summary itself. */}
      <g transform="rotate(3 206 124)">
        <rect x="102" y="28" width="206" height="190" rx="16" className={styles.paperOnForest} />
        <rect x="120" y="44" width="106" height="22" rx="11" className={styles.tileMint} />
        <text x="131" y="59.5" fontSize="12.5" className={styles.textStrong}>Customers say</text>

        <text x="120" y="90" fontSize="13" className={styles.textBody}>Shoppers love the soft</text>
        <text x="120" y="107" fontSize="13" className={styles.textBody}>feel and fast delivery.</text>
        <text x="120" y="124" fontSize="13" className={styles.textBody}>A few say it runs small.</text>

        <rect x="120" y="138" width="170" height="1" className={styles.rule} />

        <rect x="120" y="150" width="58" height="24" rx="12" className={styles.tilePale} />
        <text x="149" y="166.5" fontSize="12" textAnchor="middle" className={styles.textStrong}>Comfort</text>
        <rect x="182" y="150" width="58" height="24" rx="12" className={styles.tilePale} />
        <text x="211" y="166.5" fontSize="12" textAnchor="middle" className={styles.textStrong}>Delivery</text>
        <rect x="244" y="150" width="46" height="24" rx="12" className={styles.tilePale} />
        <text x="267" y="166.5" fontSize="12" textAnchor="middle" className={styles.textStrong}>Sizing</text>

        <text x="120" y="200" fontSize="12" className={styles.textQuiet}>From 128 reviews</text>
      </g>
    </ArtworkFrame>
  );
}
