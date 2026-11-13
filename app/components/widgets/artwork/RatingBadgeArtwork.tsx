// Showcase artwork for the Product Rating Badge (block handle `rating_badge`).
//
// What the widget is: one line — stars, the average, the count — sitting under the product
// title, near the buy button. It is small, so the piece is the product page around it, with
// that one line ringed. Everything else on the card is there to say where it lives.
import { ArtworkFrame, ArtworkPhoto, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

export function RatingBadgeArtwork() {
  return (
    <ArtworkFrame ground="pale" glowAt={{ x: 200, y: 96 }}>
      <g transform="rotate(3 160 122)">
        <rect x="28" y="32" width="264" height="178" rx="16" className={styles.paper} />
        <ArtworkPhoto x={42} y={46} width={104} height={150} subject="mug" radius={10} />

        <text x="162" y="74" fontSize="14.5" className={styles.textStrong}>Stoneware Mug</text>

        {/* The badge. */}
        <rect x="155" y="84" width="122" height="32" rx="16" className={styles.halo} />
        <rect x="155" y="84" width="122" height="32" rx="16" className={styles.haloRing} />
        <ArtworkStars x={164} y={93} size={13} className={styles.starsOnPaper} />
        <text x="241" y="105" fontSize="13.5" className={styles.textStrong}>4.8</text>

        <text x="162" y="136" fontSize="12" className={styles.textQuiet}>128 reviews</text>
        <text x="162" y="160" fontSize="15" className={styles.textStrong}>$28.00</text>

        <rect x="162" y="170" width="110" height="28" rx="14" className={styles.inkStrong} />
        <text x="217" y="188.5" fontSize="12.5" textAnchor="middle" className={styles.textOnButton}>Add to cart</text>
      </g>
    </ArtworkFrame>
  );
}
