// Showcase artwork for the Product Reviews widget (block handle `star_rating`).
//
// What the widget is: the full review section of a product page — the average and its
// breakdown, a way to write a review, and then the reviews themselves. So the piece is that
// section as one sheet, continuing off the bottom of the stage: the list goes on.
import { ArtworkFrame, ArtworkStars, ArtworkVerified } from "./ArtworkFrame";
import styles from "./artwork.module.css";

/** Share of reviews at each rating, five stars first. Drawn as bar length only. */
const DISTRIBUTION = [0.78, 0.14, 0.05, 0.02, 0.01];

export function ProductReviewsArtwork() {
  return (
    <ArtworkFrame ground="fog" glowAt={{ x: 150, y: 96 }}>
      <g transform="translate(0 -9) rotate(-3 160 130)">
        <rect x="34" y="22" width="252" height="260" rx="16" className={styles.paper} />

        {/* Summary. */}
        <text x="52" y="76" fontSize="42" className={styles.numeral}>4.8</text>
        <ArtworkStars x={52} y={86} size={13} className={styles.starsOnPaper} />
        <text x="52" y="118" fontSize="12" className={styles.textQuiet}>128 reviews</text>

        {DISTRIBUTION.map((share, index) => {
          const y = 44 + index * 16;

          return (
            <g key={index}>
              <text x="160" y={y + 8.5} fontSize="12" textAnchor="middle" className={styles.textQuiet}>
                {5 - index}
              </text>
              <rect x="172" y={y + 1} width="96" height="7" rx="3.5" className={styles.inkFaint} />
              <rect x="172" y={y + 1} width={Math.max(96 * share, 5)} height="7" rx="3.5" className={styles.inkStrong} />
            </g>
          );
        })}

        <rect x="52" y="132" width="118" height="28" rx="14" className={styles.inkStrong} />
        <text x="111" y="150.5" fontSize="12.5" textAnchor="middle" className={styles.textOnButton}>Write a review</text>

        <rect x="52" y="174" width="216" height="1" className={styles.rule} />

        {/* The first review in the list. */}
        <circle cx="65" cy="198" r="13" className={styles.tileMint} />
        <text x="65" y="202.5" fontSize="12.5" textAnchor="middle" className={styles.textStrong}>M</text>
        <text x="86" y="196" fontSize="13" className={styles.textStrong}>Maya K.</text>
        <ArtworkVerified x={137} y={186} size={11} />
        <ArtworkStars x={86} y={201} size={10} className={styles.starsOnPaper} />
        <text x="52" y="236" fontSize="13.5" className={styles.textStrong}>Fits perfectly</text>
      </g>
    </ArtworkFrame>
  );
}
