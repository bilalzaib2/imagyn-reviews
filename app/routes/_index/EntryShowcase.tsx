import { ProductReviewsArtwork } from "../../components/widgets/artwork/ProductReviewsArtwork";
import { RatingBadgeArtwork } from "../../components/widgets/artwork/RatingBadgeArtwork";
import { ReviewCarouselArtwork } from "../../components/widgets/artwork/ReviewCarouselArtwork";
import { VideoCarouselArtwork } from "../../components/widgets/artwork/VideoCarouselArtwork";

import styles from "./styles.module.css";

// The sign-in page's one visual: four of the app's own widget illustrations, the same
// artwork a merchant meets in the Widgets screen a moment after signing in. It replaces a
// three-box "collect, understand, showcase" diagram that used star dingbats and described
// the product instead of showing any of it.
//
// Showcase artwork is illustration, not a preview (see ArtworkFrame.tsx), so the caption
// under each tile names the widget and nothing here pretends to be a merchant's own data.
const TILES = [
  { key: "reviews", label: "Product Reviews", note: "Product page", Artwork: ProductReviewsArtwork },
  { key: "badge", label: "Rating Badge", note: "Beside the price", Artwork: RatingBadgeArtwork },
  { key: "carousel", label: "Review Carousel", note: "Homepage", Artwork: ReviewCarouselArtwork },
  { key: "video", label: "Video Reviews Carousel", note: "On Pro", Artwork: VideoCarouselArtwork },
] as const;

export function EntryShowcase() {
  return (
    <figure className={styles.showcase}>
      <ul className={styles.tiles}>
        {TILES.map(({ key, label, note, Artwork }, index) => (
          <li key={key} className={styles.tile} style={{ animationDelay: `${160 + index * 110}ms` }}>
            <div className={styles.tileArt}>
              <Artwork />
            </div>
            <p className={styles.tileLabel}>
              {label}
              <span className={styles.tileNote}>{note}</span>
            </p>
          </li>
        ))}
      </ul>
      <figcaption className={styles.showcaseCaption}>
        Four of the ten storefront widgets. Illustrations from the app&rsquo;s widget gallery.
      </figcaption>
    </figure>
  );
}
