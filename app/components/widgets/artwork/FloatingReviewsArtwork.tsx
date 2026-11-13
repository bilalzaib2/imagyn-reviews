// Showcase artwork for Floating Reviews (app embed `floating_reviews`).
//
// What the widget is: a tab pinned to the edge of every page that opens a panel of reviews
// over the storefront. So the piece is a page sitting back, and the panel pulled out in
// front of it by its tab — the tab is the widget's whole presence until someone clicks it.
import { ArtworkFrame, ArtworkPhoto, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

export function FloatingReviewsArtwork() {
  return (
    <ArtworkFrame ground="pale" glowAt={{ x: 210, y: 110 }}>
      {/* The storefront page underneath. */}
      <rect x="-16" y="24" width="210" height="240" rx="12" className={styles.paperBack} />
      <ArtworkPhoto x={0} y={40} width={96} height={104} subject="tote" radius={8} />
      <rect x="0" y="156" width="78" height="7" rx="3.5" className={styles.inkSoft} />
      <rect x="0" y="171" width="52" height="6" rx="3" className={styles.inkFaint} />
      <rect x="0" y="190" width="96" height="24" rx="12" className={styles.inkFaint} />

      <g transform="rotate(-2 220 128)">
        {/* The tab. */}
        <rect x="104" y="86" width="40" height="92" rx="10" className={styles.inkStrong} />
        <text x="122" y="132" fontSize="12.5" textAnchor="middle" transform="rotate(-90 122 132)" className={styles.textOnButton}>
          Reviews
        </text>

        {/* The panel it opens. */}
        <rect x="130" y="30" width="176" height="196" rx="14" className={styles.paper} />
        <text x="148" y="76" fontSize="34" className={styles.numeral}>4.8</text>
        <ArtworkStars x={210} y={50} size={12} className={styles.starsOnPaper} />
        <text x="210" y="80" fontSize="12" className={styles.textQuiet}>128 reviews</text>
        <rect x="148" y="94" width="140" height="1" className={styles.rule} />

        <ArtworkStars x={148} y={106} size={10} className={styles.starsOnPaper} />
        <text x="148" y="136" fontSize="13" className={styles.textStrong}>Sturdy and roomy</text>
        <text x="148" y="152" fontSize="12" className={styles.textQuiet}>Jonas P.</text>
        <rect x="148" y="164" width="140" height="1" className={styles.rule} />

        <ArtworkStars x={148} y={176} size={10} filled={4} className={styles.starsOnPaper} />
        <text x="148" y="206" fontSize="13" className={styles.textStrong}>Great everyday bag</text>
      </g>
    </ArtworkFrame>
  );
}
