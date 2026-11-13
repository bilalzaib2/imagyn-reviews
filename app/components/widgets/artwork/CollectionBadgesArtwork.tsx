// Showcase artwork for Collection Rating Badges (app embed `collection_rating_badges`).
//
// What the widget is: a rating under every product on a collection page. So the piece is a
// row of product tiles, each with its stars and count, the middle one lifted forward with
// its rating ringed — the same mark the Rating Badge piece rings, here repeated across a grid.
import { ArtworkFrame, ArtworkPhoto, ArtworkStars, type ArtworkPhotoSubject } from "./ArtworkFrame";
import styles from "./artwork.module.css";

const TILES: Array<{ x: number; subject: ArtworkPhotoSubject; name: string; price: string; count: string; filled: number }> = [
  { x: 8, subject: "tote", name: "Canvas Tote", price: "$34", count: "42", filled: 5 },
  { x: 113, subject: "candle", name: "Soy Candle", price: "$22", count: "96", filled: 5 },
  { x: 218, subject: "plant", name: "Monstera", price: "$48", count: "17", filled: 4 },
];

export function CollectionBadgesArtwork() {
  return (
    <ArtworkFrame ground="fog" glowAt={{ x: 160, y: 100 }}>
      <g transform="rotate(-4 160 120)">
        {TILES.map((tile, index) => {
          const focus = index === 1;
          const y = focus ? 26 : 40;

          return (
            <g key={tile.name}>
              <rect x={tile.x} y={y} width="94" height="170" rx="12" className={focus ? styles.paper : styles.paperBack} />
              <ArtworkPhoto x={tile.x + 7} y={y + 7} width={80} height={86} subject={tile.subject} radius={8} />
              <text x={tile.x + 9} y={y + 113} fontSize="12.5" className={styles.textStrong}>{tile.name}</text>
              <text x={tile.x + 9} y={y + 129} fontSize="12" className={styles.textQuiet}>{tile.price}</text>
              {focus ? (
                <>
                  <rect x={tile.x + 4} y={y + 137} width="86" height="24" rx="12" className={styles.halo} />
                  <rect x={tile.x + 4} y={y + 137} width="86" height="24" rx="12" className={styles.haloRing} />
                </>
              ) : null}
              <ArtworkStars
                x={tile.x + 10}
                y={y + 144}
                size={9.5}
                filled={tile.filled}
                className={focus ? styles.starsOnPaper : styles.starsOnPaperBack}
              />
              <text x={tile.x + 67} y={y + 153.5} fontSize="12" className={styles.textQuiet}>{tile.count}</text>
            </g>
          );
        })}
      </g>
    </ArtworkFrame>
  );
}
