// Showcase artwork for the Store AI Summary (block handle `store_ai_summary`, Pro).
//
// What the widget is: the same idea as the product summary, at store scale — what customers
// praise and what they would change, across every review the shop has. So where the product
// piece is a paragraph with chips, this one is the two lists the feature actually stores:
// what was loved, and what could improve. Showing the second list is the point; a summary
// that only flatters is an advert.
import { ArtworkFrame, ArtworkVerified } from "./ArtworkFrame";
import styles from "./artwork.module.css";

const LOVED = ["Fast delivery", "Product quality", "Helpful support"];
const IMPROVE = ["Packaging", "Size guide"];

export function StoreAiSummaryArtwork() {
  return (
    <ArtworkFrame ground="forest" glowAt={{ x: 120, y: 110 }}>
      {/* The shop's pages, behind. */}
      <rect x="-30" y="6" width="150" height="60" rx="12" className={styles.paperBackOnForest} transform="rotate(-6 40 30)" />

      <g transform="rotate(-3 180 124)">
        <rect x="30" y="28" width="320" height="196" rx="16" className={styles.paperOnForest} />

        <text x="50" y="62" fontSize="15.5" className={styles.textStrong}>What shoppers say</text>
        <text x="50" y="84" fontSize="12.5" className={styles.textBody}>Quick shipping and quality come up</text>
        <text x="50" y="100" fontSize="12.5" className={styles.textBody}>most across 2,140 reviews.</text>

        <rect x="50" y="114" width="250" height="1" className={styles.rule} />

        <text x="50" y="136" fontSize="12" className={styles.textQuiet}>Loved</text>
        {LOVED.map((item, index) => (
          <g key={item}>
            <ArtworkVerified x={50} y={146 + index * 22} size={12} />
            <text x="68" y={156.5 + index * 22} fontSize="13" className={styles.textStrong}>{item}</text>
          </g>
        ))}

        <text x="192" y="136" fontSize="12" className={styles.textQuiet}>Could improve</text>
        {IMPROVE.map((item, index) => (
          <g key={item}>
            <circle cx="198" cy={152 + index * 22} r="5" className={styles.strokeSoft} />
            <text x="210" y={156.5 + index * 22} fontSize="13" className={styles.textBody}>{item}</text>
          </g>
        ))}
      </g>
    </ArtworkFrame>
  );
}
