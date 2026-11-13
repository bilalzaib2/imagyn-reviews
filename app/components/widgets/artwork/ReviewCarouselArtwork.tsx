// Showcase artwork for the Review Carousel (block handle `review_carousel`).
//
// What the widget is: featured reviews on one track, one in focus, more to either side. So
// the piece is a real review card — customer photo, rating, a title, a sentence, a verified
// name — lifted forward on a tilted track, with its neighbours running off both edges of the
// stage and the carousel's own arrows and dots underneath, level, to anchor the tilt.
import { ArtworkFrame, ArtworkPhoto, ArtworkStars, ArtworkVerified } from "./ArtworkFrame";
import styles from "./artwork.module.css";

export function ReviewCarouselArtwork() {
  return (
    <ArtworkFrame ground="pale" glowAt={{ x: 160, y: 104 }}>
      <g transform="rotate(-4 160 118)">
        {/* Left neighbour. Its words run off the stage, the way the previous slide does. */}
        <rect x="-52" y="42" width="122" height="150" rx="12" className={styles.paperBack} />
        <ArtworkPhoto x={-44} y={50} width={106} height={58} subject="mug" radius={8} />
        <ArtworkStars x={-2} y={117} size={10} className={styles.starsOnPaperBack} />
        <text x="-34" y="148" fontSize="12.5" className={styles.textQuiet}>Perfect little gift</text>

        {/* Right neighbour. */}
        <rect x="250" y="42" width="122" height="150" rx="12" className={styles.paperBack} />
        <ArtworkPhoto x={258} y={50} width={106} height={58} subject="plant" radius={8} />
        <ArtworkStars x={262} y={117} size={10} filled={4} className={styles.starsOnPaperBack} />
        <text x="262" y="148" fontSize="12.5" className={styles.textQuiet}>Thriving weeks later</text>

        {/* The review in focus. Kept clear of the stage's top edge: after the tilt its upper
            corner is the highest point in the piece, and a clipped photo reads as a mistake. */}
        <rect x="84" y="26" width="152" height="180" rx="14" className={styles.paper} />
        <ArtworkPhoto x={92} y={34} width={136} height={58} subject="serum" radius={9} />
        <ArtworkStars x={98} y={101} size={13} className={styles.starsOnPaper} />
        <text x="98" y="135" fontSize="14.5" className={styles.textStrong}>Glows in a week</text>
        <text x="98" y="152" fontSize="12" className={styles.textBody}>Absorbs fast, with no</text>
        <text x="98" y="167" fontSize="12" className={styles.textBody}>sticky finish.</text>
        <ArtworkVerified x={98} y={178} size={11} />
        <text x="114" y="188" fontSize="12" className={styles.textQuiet}>Amelia R.</text>
      </g>

      {/* The carousel's own controls. */}
      <circle cx="116" cy="225" r="9" className={styles.tileIvory} />
      <path d="M118 221l-4 4 4 4" className={styles.strokeForest} />
      <circle cx="204" cy="225" r="9" className={styles.tileIvory} />
      <path d="M202 221l4 4-4 4" className={styles.strokeForest} />
      <circle cx="142" cy="225" r="3" className={styles.dot} />
      <rect x="150" y="222" width="16" height="6" rx="3" className={styles.dotActive} />
      <circle cx="174" cy="225" r="3" className={styles.dot} />
      <circle cx="184" cy="225" r="3" className={styles.dot} />
    </ArtworkFrame>
  );
}
