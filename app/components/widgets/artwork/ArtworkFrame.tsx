// The shared stage every piece of widget showcase artwork is drawn on.
//
// SHOWCASE ARTWORK IS NOT A PREVIEW. It is an original illustration for a catalog card: it
// says what a widget is for, at a glance, in IMAGYN's own visual language. It never responds
// to a setting and must never be shown where a merchant expects to see how their widget will
// actually look — that is the interactive preview's job, and the preview runs the real
// storefront code.
//
// One grammar for all ten, so the catalog reads as a set rather than ten unrelated drawings:
//   - a 4:3 stage on one of three grounds (fog, pale green, forest);
//   - a soft glow behind the subject, the only gradient in the piece;
//   - one object as the subject, slightly tilted and allowed to crop at the stage edge;
//   - real words, set large. A review is made of language, and a card of grey bars says
//     "placeholder", not "review". Copy is short enough to be set at 12 stage units or more,
//     which is about 10px on the smallest catalog card and larger everywhere else. Anything
//     that would have to be smaller than that is left out rather than shrunk;
//   - customer media drawn as small vector still-lifes (ArtworkPhoto), never a raster image
//     and never an empty tile.
//
// The stage is decorative: the card's own heading and description carry the meaning, so the
// SVG is hidden from assistive technology rather than given an alt that repeats them. The
// words inside it are sample content, not interface copy.
import { useId, type ReactNode } from "react";

import styles from "./artwork.module.css";

export type ArtworkGround = "fog" | "pale" | "forest";

/** The drawing surface every composition uses. Fixed, so a coordinate means the same thing in
 *  all ten files. */
export const ARTWORK_WIDTH = 320;
export const ARTWORK_HEIGHT = 240;

const GROUND_CLASS: Record<ArtworkGround, string> = {
  fog: styles.groundFog,
  pale: styles.groundPale,
  forest: styles.groundForest,
};

interface ArtworkFrameProps {
  ground: ArtworkGround;
  /** Where the glow sits, in stage coordinates. Defaults to behind the centre of the stage. */
  glowAt?: { x: number; y: number };
  children: ReactNode;
}

export function ArtworkFrame({ ground, glowAt = { x: 160, y: 110 }, children }: ArtworkFrameProps) {
  // Two catalog cards on one page must not share a gradient id, or the second paints with
  // the first one's definition.
  const glowId = useId();

  return (
    <div className={`${styles.frame} ${GROUND_CLASS[ground]}`}>
      <svg
        className={styles.stage}
        viewBox={`0 0 ${ARTWORK_WIDTH} ${ARTWORK_HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <radialGradient id={glowId} gradientUnits="userSpaceOnUse" cx={glowAt.x} cy={glowAt.y} r="170">
            <stop offset="0" className={styles.glowInner} />
            <stop offset="1" className={styles.glowOuter} />
          </radialGradient>
        </defs>
        <rect width={ARTWORK_WIDTH} height={ARTWORK_HEIGHT} fill={`url(#${glowId})`} />
        {children}
      </svg>
    </div>
  );
}

const STAR_PATH = "M12 2.75l2.84 5.75 6.36.92-4.6 4.48 1.09 6.34L12 17.46l-5.69 3.18 1.09-6.34-4.6-4.48 6.36-.92L12 2.75z";

interface ArtworkStarsProps {
  x: number;
  y: number;
  /** Edge length of one star, in stage units. */
  size: number;
  /** How many of the five are filled. The rest are drawn as outlines, or as faint solids
   *  when the row is too small for an outline to survive. */
  filled?: number;
  className: string;
}

/** A row of five stars, drawn from the same path as the product's own StarRating so the
 *  illustration and the interface agree on what a star looks like. */
export function ArtworkStars({ x, y, size, filled = 5, className }: ArtworkStarsProps) {
  const scale = size / 24;
  const step = size * 1.12;

  return (
    <g className={className}>
      {Array.from({ length: 5 }, (_, index) => (
        <path
          key={index}
          d={STAR_PATH}
          transform={`translate(${x + index * step} ${y}) scale(${scale})`}
          // Below 9 units an outline is two hairlines a pixel apart and reads as a smudge, so
          // a small unfilled star is drawn as a faint solid instead.
          className={index < filled ? styles.starFilled : size >= 9 ? styles.starOutline : styles.starFaint}
        />
      ))}
    </g>
  );
}

/** A tick in a filled circle — the "verified buyer" mark. `size` is its diameter. */
export function ArtworkVerified({ x, y, size, onForest = false }: { x: number; y: number; size: number; onForest?: boolean }) {
  const scale = size / 12;

  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle cx="6" cy="6" r="6" className={onForest ? styles.verifiedOnForest : styles.verified} />
      <path d="M3.4 6.2l1.8 1.8 3.5-3.7" className={onForest ? styles.verifiedTickOnForest : styles.verifiedTick} />
    </g>
  );
}

export type ArtworkPhotoSubject = "serum" | "mug" | "plant" | "tote" | "candle";

interface ArtworkPhotoProps {
  x: number;
  y: number;
  width: number;
  height: number;
  subject: ArtworkPhotoSubject;
  /** Corner radius. Pass 0 where the photo is clipped by something else. */
  radius?: number;
}

/** A customer photo, drawn. Each subject is a small still-life on a 60-unit square that is
 *  scaled to cover whatever box it is given, the way a real photo is cropped to its tile. */
export function ArtworkPhoto({ x, y, width, height, subject, radius = 8 }: ArtworkPhotoProps) {
  const clipId = useId();

  return (
    <g>
      <clipPath id={clipId}>
        <rect x={x} y={y} width={width} height={height} rx={radius} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <svg x={x} y={y} width={width} height={height} viewBox="0 0 60 60" preserveAspectRatio="xMidYMid slice">
          {PHOTO_SUBJECTS[subject]}
        </svg>
      </g>
    </g>
  );
}

const PHOTO_SUBJECTS: Record<ArtworkPhotoSubject, ReactNode> = {
  serum: (
    <>
      <rect x="-30" y="-30" width="120" height="120" className={styles.photoMint} />
      <rect x="-30" y="43" width="120" height="50" className={styles.photoPale} />
      <ellipse cx="30" cy="47" rx="12" ry="2.6" className={styles.photoShadow} />
      <rect x="23" y="22" width="14" height="25" rx="3.5" className={styles.photoTeal} />
      <rect x="27" y="15" width="6" height="8" className={styles.photoForest} />
      <rect x="25.5" y="9" width="9" height="7" rx="2" className={styles.photoForest} />
      <rect x="25.5" y="30" width="9" height="9" rx="1.5" className={styles.photoIvory} />
    </>
  ),
  mug: (
    <>
      <rect x="-30" y="-30" width="120" height="120" className={styles.photoPale} />
      <rect x="-30" y="44" width="120" height="50" className={styles.photoIvory} />
      <ellipse cx="29" cy="46" rx="14" ry="2.8" className={styles.photoShadow} />
      <path d="M39 28h3.5a6 6 0 010 12H39" className={styles.photoStrokeForest} />
      <rect x="18" y="22" width="22" height="24" rx="5" className={styles.photoForest} />
      <ellipse cx="29" cy="23.5" rx="9" ry="2.4" className={styles.photoTeal} />
    </>
  ),
  plant: (
    <>
      <rect x="-30" y="-30" width="120" height="120" className={styles.photoFog} />
      <rect x="-30" y="46" width="120" height="50" className={styles.photoIvory} />
      <ellipse cx="30" cy="49" rx="12" ry="2.4" className={styles.photoShadow} />
      <ellipse cx="22" cy="24" rx="5" ry="11" transform="rotate(-28 22 24)" className={styles.photoSage} />
      <ellipse cx="38" cy="24" rx="5" ry="11" transform="rotate(28 38 24)" className={styles.photoFreshMint} />
      <ellipse cx="30" cy="19" rx="5" ry="12" className={styles.photoTeal} />
      <path d="M21 34h18l-2.4 15H23.4z" className={styles.photoForest} />
    </>
  ),
  tote: (
    <>
      <rect x="-30" y="-30" width="120" height="120" className={styles.photoSage} />
      <rect x="-30" y="47" width="120" height="50" className={styles.photoMint} />
      <ellipse cx="30" cy="50" rx="17" ry="2.6" className={styles.photoShadow} />
      {/* Two long straps and a wide, soft body: the silhouette has to say "bag", and a short
          handle over a square body says "padlock". */}
      <path d="M21 29C21 8 39 8 39 29" className={styles.photoStrapForest} />
      <path d="M12 27h36l-3.5 23h-29z" className={styles.photoIvory} />
      <rect x="25" y="35" width="10" height="6" rx="1.5" className={styles.photoSage} />
    </>
  ),
  candle: (
    <>
      <rect x="-30" y="-30" width="120" height="120" className={styles.photoTeal} />
      <rect x="-30" y="45" width="120" height="50" className={styles.photoForest} />
      <path d="M30 12c3 4 3 7 0 9-3-2-3-5 0-9z" className={styles.photoGold} />
      <rect x="29.3" y="20" width="1.4" height="5" className={styles.photoIvory} />
      <rect x="19" y="25" width="22" height="22" rx="3" className={styles.photoIvory} />
      <rect x="23" y="32" width="14" height="8" rx="1.5" className={styles.photoMint} />
    </>
  ),
};
