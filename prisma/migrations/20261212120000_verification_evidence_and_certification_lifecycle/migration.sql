-- Verification evidence, storefront review policy and the Imagyn Certified lifecycle.
-- Additive only: nullable columns, or NOT NULL with a default that reproduces today's
-- behaviour (webReviewPolicy 'everyone', webReviewEmailConfirmation false). No existing row
-- is updated; labelling existing verified reviews is a separate, dry-run-first backfill
-- (scripts/backfill-verification-source.mjs).

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "webReviewEmailConfirmation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "webReviewPolicy" TEXT NOT NULL DEFAULT 'everyone';

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "emailConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "verificationSource" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedOrderId" TEXT;

-- AlterTable
ALTER TABLE "TrustCertification" ADD COLUMN     "failingSince" TIMESTAMP(3),
ADD COLUMN     "graceEndsAt" TIMESTAMP(3),
ADD COLUMN     "lastNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "lastNotifiedStatus" TEXT,
ADD COLUMN     "recheckFailedAt" TIMESTAMP(3);
