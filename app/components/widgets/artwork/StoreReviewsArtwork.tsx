// Showcase artwork for Store Reviews (block handle `store_reviews`).
//
// What the widget is: the store's reputation as a whole, on the homepage — one large score
// across every product, and how the ratings break down. So the numeral is the subject, set
// larger than anywhere else in the set, under a strip of storefront header that says this is
// the shop's front page and not a product.
import { ArtworkFrame, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

const DISTRIBUTION = [0.86, 0.09, 0.03, 0.01, 0.01];

export function StoreReviewsArtwork() {
  return (
    <ArtworkFrame ground="fog" glowAt={{ x: 120, y: 120 }}>
      <g transform="rotate(-2 160 124)">
        <rect x="24" y="28" width="272" height="186" rx="16" className={styles.paper} />

        {/* Storefront header. */}
        <circle cx="46" cy="50" r="7" className={styles.tileTeal} />
        <rect x="204" y="47" width="20" height="6" rx="3" className={styles.inkFaint} />
        <rect x="230" y="47" width="20" height="6" rx="3" className={styles.inkFaint} />
        <rect x="256" y="47" width="20" height="6" rx="3" className={styles.inkFaint} />
        <rect x="24" y="68" width="272" height="1" className={styles.rule} />

        <text x="42" y="96" fontSize="14" className={styles.textStrong}>Loved by customers</text>
        <text x="40" y="156" fontSize="56" className={styles.numeral}>4.9</text>
        <ArtworkStars x={42} y={166} size={14} className={styles.starsOnPaper} />
        <text x="42" y="200" fontSize="12" className={styles.textQuiet}>2,140 reviews</text>

        {DISTRIBUTION.map((share, index) => {
          const y = 110 + index * 17;

          return (
            <g key={index}>
              <text x="170" y={y + 9} fontSize="12" textAnchor="middle" className={styles.textQuiet}>
                {5 - index}
              </text>
              <rect x="182" y={y + 1} width="96" height="8" rx="4" className={styles.inkFaint} />
              <rect x="182" y={y + 1} width={Math.max(96 * share, 5)} height="8" rx="4" className={styles.inkStrong} />
            </g>
          );
        })}
      </g>
    </ArtworkFrame>
  );
}
