// Showcase artwork, keyed by theme-extension block handle — the same handles
// app.widgets.add-to-theme.tsx allows, so a catalog card can look its artwork up by the
// handle it already has.
import type { ComponentType } from "react";

import { AiReviewSummaryArtwork } from "./AiReviewSummaryArtwork";
import { CollectionBadgesArtwork } from "./CollectionBadgesArtwork";
import { FloatingReviewsArtwork } from "./FloatingReviewsArtwork";
import { ProductReviewsArtwork } from "./ProductReviewsArtwork";
import { RatingBadgeArtwork } from "./RatingBadgeArtwork";
import { ReviewCarouselArtwork } from "./ReviewCarouselArtwork";
import { StoreAiSummaryArtwork } from "./StoreAiSummaryArtwork";
import { StoreReviewsArtwork } from "./StoreReviewsArtwork";
import { TrustBadgeArtwork } from "./TrustBadgeArtwork";
import { VideoCarouselArtwork } from "./VideoCarouselArtwork";

export const WIDGET_ARTWORK: Record<string, ComponentType> = {
  star_rating: ProductReviewsArtwork,
  rating_badge: RatingBadgeArtwork,
  collection_rating_badges: CollectionBadgesArtwork,
  review_carousel: ReviewCarouselArtwork,
  video_reviews_carousel: VideoCarouselArtwork,
  store_reviews: StoreReviewsArtwork,
  floating_reviews: FloatingReviewsArtwork,
  trust_badge: TrustBadgeArtwork,
  ai_review_summary: AiReviewSummaryArtwork,
  store_ai_summary: StoreAiSummaryArtwork,
};
