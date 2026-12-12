// The store's own reviews, for the Product Reviews editor's preview ("Your reviews").
//
// Same data, same filters, same shape as the storefront endpoint (api.reviews.tsx): published
// reviews of one product and the products grouped with it, the gallery from those reviews, and
// the product's AI summary when the merchant shows it. Picks the product with the most
// published reviews, so the preview shows the store at its fullest. Admin-only: the editor
// passes it into the preview frame by postMessage; the frame itself never reads store data.
import prisma from "../db.server";
import { ReviewStatus } from "@prisma/client";
import { getAiSummary } from "./aiSummary.server";
import { getGroupedProductIds } from "./productGroup.server";
import { getProductMediaGallery } from "./reviewMedia.server";
import { getPublicReviewSummary, getStorefrontProductReviewPage } from "./review.server";
import { LIVE_REVIEW } from "./review.shared";
import type { ProductReviewsPreviewData } from "./productReviewsSettings.shared";

const PREVIEW_PAGE = 10;

export async function getProductReviewsPreviewData(storeId: string, showAiSummary: boolean): Promise<ProductReviewsPreviewData | null> {
  const [top] = await prisma.review.groupBy({
    by: ["productId"],
    where: { storeId, ...LIVE_REVIEW, status: ReviewStatus.APPROVED },
    _count: { _all: true },
    orderBy: { _count: { productId: "desc" } },
    take: 1,
  });
  if (!top) return null;

  const product = await prisma.product.findFirst({ where: { id: top.productId, storeId }, select: { id: true, name: true } });
  if (!product) return null;

  const productIds = await getGroupedProductIds(product.id);
  const [summary, page, gallery, aiSummary] = await Promise.all([
    getPublicReviewSummary(productIds),
    getStorefrontProductReviewPage(productIds, { sort: "recent", filter: "", offset: 0, limit: PREVIEW_PAGE }),
    getProductMediaGallery(productIds),
    showAiSummary ? getAiSummary(product.id) : Promise.resolve(null),
  ]);

  return {
    productName: product.name,
    summary,
    reviews: page.reviews.map((review) => ({
      id: review.id,
      reviewerName: review.reviewerName,
      verifiedPurchase: review.verifiedPurchase,
      rating: review.rating,
      title: review.title,
      content: review.content,
      createdAt: review.createdAt.toISOString(),
      reply: review.reply,
      repliedAt: review.repliedAt ? review.repliedAt.toISOString() : null,
      helpfulCount: review.helpfulCount,
      notHelpfulCount: review.notHelpfulCount,
      myVote: null,
      media: review.media.map((item) => ({ id: item.id, type: item.type, url: item.url, thumbnailUrl: item.thumbnailUrl })),
    })),
    gallery: gallery.map((item) => ({ id: item.id, reviewId: item.reviewId, type: item.type, url: item.url, thumbnailUrl: item.thumbnailUrl })),
    aiSummary: aiSummary ? { summary: aiSummary.summary, recommendation: aiSummary.recommendation } : null,
  };
}
