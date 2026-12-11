// Labels the evidence behind reviews that were already Verified Buyer before
// Review.verificationSource existed (migration 20261212120000).
//
// WHAT IT CHANGES, AND WHAT IT NEVER CHANGES
//
// It writes only verificationSource and verifiedOrderId, and only on reviews whose
// verificationSource is still null and whose verifiedPurchase is true. It never sets, clears or
// otherwise touches verifiedPurchase: every review that shows Verified Buyer today still shows
// it afterwards, and no unverified review becomes verified.
//
//   order_backed   the review matches a completed review request created from a Shopify order
//                  (same store, product and email, reviewed within ten minutes of the review)
//   legacy_seeded  everything else: seeded data, or the admin checkbox that existed until
//                  2026-12-12. The label says only that no evidence was recorded.
//
// Until it runs, the admin labels those reviews exactly as legacy_seeded would
// (reviewVerification.shared.ts's verificationEvidenceLabel), so running it is not urgent.
//
// USAGE
//
//   node scripts/backfill-verification-source.mjs [--shop <domain>]
//       Dry run. Read-only: counts what each verified review would be labelled.
//
//   node scripts/backfill-verification-source.mjs --shop <domain> --apply --backup <file>
//       Writes, in one transaction, after saving the ids it will label to <file>.
//
//   node scripts/backfill-verification-source.mjs --restore <file>
//       Sets verificationSource and verifiedOrderId back to null on exactly those reviews.
//
// Refuses a non-local database unless --allow-remote is passed (production is reachable only
// from inside the Railway container, so that is always a deliberate act after a dry run).
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? null : args[index + 1] ?? null;
};

const APPLY = flag("--apply");
const SHOP = option("--shop");
const BACKUP = option("--backup");
const RESTORE = option("--restore");
const MATCH_WINDOW_MS = 10 * 60 * 1000;

const url = process.env.DATABASE_URL || "";
const host = url.match(/@([^:/?]+)/)?.[1] ?? "";
if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flag("--allow-remote")) {
  console.error(`Refusing to run: DATABASE_URL points at "${host || "an unparseable host"}", not a local database. Pass --allow-remote only after a dry run.`);
  process.exit(2);
}
if (APPLY && RESTORE) {
  console.error("--apply and --restore are separate operations; pass one.");
  process.exit(2);
}
if (APPLY && (!SHOP || !BACKUP)) {
  console.error("--apply needs --shop <domain> and --backup <file>.");
  process.exit(2);
}
if (APPLY && existsSync(BACKUP)) {
  console.error(`Refusing to overwrite an existing backup: ${BACKUP}`);
  process.exit(2);
}

const prisma = new PrismaClient();

if (RESTORE) {
  const backup = JSON.parse(readFileSync(RESTORE, "utf8"));
  console.log(`RESTORING ${backup.reviewIds.length} reviews from ${RESTORE} (taken ${backup.takenAt}, ${backup.shop})`);
  await prisma.review.updateMany({
    where: { id: { in: backup.reviewIds } },
    data: { verificationSource: null, verifiedOrderId: null },
  });
  await prisma.$disconnect();
  process.exit(0);
}

const stores = await prisma.store.findMany({
  where: SHOP ? { domain: SHOP } : {},
  select: { id: true, slug: true, domain: true },
});
if (SHOP && stores.length === 0) {
  console.error(`No store with shop "${SHOP}".`);
  await prisma.$disconnect();
  process.exit(2);
}

console.log(`${APPLY ? "APPLYING" : "DRY RUN"} in ${host || "local"}\n`);

const planned = [];
for (const store of stores) {
  const reviews = await prisma.review.findMany({
    where: { storeId: store.id, verifiedPurchase: true, verificationSource: null },
    select: { id: true, productId: true, reviewerEmail: true, createdAt: true },
  });
  if (reviews.length === 0) continue;

  const requests = await prisma.reviewRequest.findMany({
    where: { storeId: store.id, reviewedAt: { not: null }, shopifyOrderId: { not: null } },
    select: { productId: true, email: true, reviewedAt: true, shopifyOrderId: true },
  });

  const counts = { order_backed: 0, legacy_seeded: 0 };
  for (const review of reviews) {
    const email = (review.reviewerEmail || "").toLowerCase();
    const match = email
      ? requests.find(
          (request) =>
            request.productId === review.productId &&
            (request.email || "").toLowerCase() === email &&
            Math.abs(request.reviewedAt.getTime() - review.createdAt.getTime()) < MATCH_WINDOW_MS,
        )
      : null;
    const source = match ? "order_backed" : "legacy_seeded";
    counts[source] += 1;
    planned.push({ id: review.id, source, orderId: match ? match.shopifyOrderId : null });
  }
  console.log(`${store.slug.padEnd(40)} order_backed=${counts.order_backed} legacy_seeded=${counts.legacy_seeded}`);
}

if (APPLY && planned.length > 0) {
  writeFileSync(BACKUP, JSON.stringify({ takenAt: new Date().toISOString(), shop: SHOP, reviewIds: planned.map((p) => p.id) }, null, 2));
  console.log(`\nBackup of ${planned.length} review ids written to ${BACKUP}`);
  await prisma.$transaction(
    planned.map((p) =>
      prisma.review.update({
        where: { id: p.id },
        data: { verificationSource: p.source, verifiedOrderId: p.orderId },
      }),
    ),
  );
}

await prisma.$disconnect();
console.log(`\n${planned.length} verified reviews ${APPLY ? "labelled" : "would be labelled"}. verifiedPurchase is never changed.`);
