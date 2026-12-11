-- Rollback for this migration. Prisma has no down-migrations, so it is recorded here.
-- Every column below is created by this migration and by nothing else, so dropping them
-- removes only what it added: the verification evidence recorded since it ran, the two
-- storefront-review settings, and the certification lifecycle timestamps. verifiedPurchase
-- itself is untouched either way. Roll the app back to the previous deployment FIRST, then run
-- this; the previous app version never reads these columns.

ALTER TABLE "TrustCertification" DROP COLUMN IF EXISTS "recheckFailedAt",
DROP COLUMN IF EXISTS "lastNotifiedStatus",
DROP COLUMN IF EXISTS "lastNotifiedAt",
DROP COLUMN IF EXISTS "graceEndsAt",
DROP COLUMN IF EXISTS "failingSince";

ALTER TABLE "Review" DROP COLUMN IF EXISTS "verifiedOrderId",
DROP COLUMN IF EXISTS "verifiedAt",
DROP COLUMN IF EXISTS "verificationSource",
DROP COLUMN IF EXISTS "emailConfirmedAt";

ALTER TABLE "Store" DROP COLUMN IF EXISTS "webReviewPolicy",
DROP COLUMN IF EXISTS "webReviewEmailConfirmation";

-- DELETE FROM "_prisma_migrations" WHERE migration_name LIKE '%verification_evidence_and_certification_lifecycle';
