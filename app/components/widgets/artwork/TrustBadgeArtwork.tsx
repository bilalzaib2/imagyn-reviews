// Showcase artwork for the Trust Badge (block handle `trust_badge`).
//
// What the widget is: a compact badge with the store's verified rating which, while the store
// meets all four requirements, becomes the Imagyn Certified seal. So the
// piece is the seal itself, built from the ring of dots in IMAGYN's own mark around a tick,
// set into a badge and resting above the footer of a page, where a trust mark usually sits.
import { ArtworkFrame, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

const SEAL = { cx: 96, cy: 112, ring: 25 };

export function TrustBadgeArtwork() {
  return (
    <ArtworkFrame ground="fog" glowAt={{ x: 160, y: 104 }}>
      {/* The page footer the badge sits above. */}
      <rect x="0" y="186" width="320" height="1" className={styles.inkFaint} />
      <rect x="40" y="204" width="56" height="6" rx="3" className={styles.inkFaint} />
      <rect x="132" y="204" width="56" height="6" rx="3" className={styles.inkFaint} />
      <rect x="224" y="204" width="56" height="6" rx="3" className={styles.inkFaint} />

      <g transform="rotate(-4 160 112)">
        <rect x="42" y="62" width="244" height="100" rx="50" className={styles.paper} />

        {/* The seal: eight dots around a tick, large on the axes and small between them. */}
        <circle cx={SEAL.cx} cy={SEAL.cy} r="38" className={styles.inkStrong} />
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index * Math.PI) / 4;
          const onAxis = index % 2 === 0;

          return (
            <circle
              key={index}
              cx={SEAL.cx + Math.cos(angle) * SEAL.ring}
              cy={SEAL.cy + Math.sin(angle) * SEAL.ring}
              r={onAxis ? 3.6 : 2.2}
              className={onAxis ? styles.tileFreshMint : styles.tileMint}
            />
          );
        })}
        <path d={`M${SEAL.cx - 9} ${SEAL.cy + 1}l6 6 12-13`} className={styles.strokeIvory} />

        <text x="146" y="104" fontSize="15" className={styles.textStrong}>Imagyn Certified</text>
        <ArtworkStars x={146} y={113} size={12} className={styles.starsOnPaper} />
        <text x="146" y="146" fontSize="12" className={styles.textQuiet}>Checked every day</text>
      </g>
    </ArtworkFrame>
  );
}
