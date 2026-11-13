// Showcase artwork for the Video Reviews Carousel (block handle `video_reviews_carousel`, Pro).
//
// What the widget is: customer videos in portrait frames, swiped through like a reel. So the
// piece is three tall frames with a play button on each, the centre one forward and
// captioned with who filmed it and what they rated — which is what separates a video review
// from a product video.
import { ArtworkFrame, ArtworkPhoto, ArtworkStars } from "./ArtworkFrame";
import styles from "./artwork.module.css";

function PlayButton({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const half = r * 0.42;

  return (
    <>
      <circle cx={cx} cy={cy} r={r} className={styles.tileIvory} />
      <path d={`M${cx - half * 0.7} ${cy - half}l${half * 1.9} ${half}-${half * 1.9} ${half}z`} className={styles.inkStrong} />
    </>
  );
}

export function VideoCarouselArtwork() {
  return (
    <ArtworkFrame ground="forest" glowAt={{ x: 160, y: 104 }}>
      <g transform="rotate(4 160 118)">
        <g opacity="0.72">
          <ArtworkPhoto x={6} y={42} width={92} height={150} subject="tote" radius={12} />
          <PlayButton cx={52} cy={110} r={12} />
          <ArtworkPhoto x={222} y={42} width={92} height={150} subject="plant" radius={12} />
          <PlayButton cx={268} cy={110} r={12} />
        </g>

        {/* The video in focus, on an ivory mount so it lifts off the forest ground. */}
        <rect x="108" y="20" width="104" height="188" rx="16" className={styles.paperOnForest} />
        <ArtworkPhoto x={113} y={25} width={94} height={178} subject="serum" radius={12} />
        <PlayButton cx={160} cy={98} r={18} />

        {/* Caption: who filmed it and what they rated. */}
        <rect x="113" y="150" width="94" height="53" rx="12" className={styles.scrim} />
        <rect x="113" y="150" width="94" height="14" className={styles.scrim} />
        <ArtworkStars x={122} y={160} size={10} className={styles.starsOnForest} />
        <text x="122" y="191" fontSize="12.5" className={styles.textOnForest}>Priya N.</text>
      </g>

      <circle cx="144" cy="228" r="3" className={styles.dotOnForest} />
      <rect x="152" y="225" width="16" height="6" rx="3" className={styles.dotActiveOnForest} />
      <circle cx="176" cy="228" r="3" className={styles.dotOnForest} />
    </ArtworkFrame>
  );
}
