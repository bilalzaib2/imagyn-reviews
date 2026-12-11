// Labels the evidence behind reviews that were already Verified Buyer before
// Review.verificationSource existed (migration 20261212120000).
//
// WHAT IT CHANGES, AND WHAT IT NEVER CHANGES
//
// It writes exactly two columns, verificationSource and verifiedOrderId, and only on reviews
// that are verifiedPurchase = true with verificationSource still null. Every other column of
// every review is left as it is, including updatedAt (the write is plain SQL for that reason,
// since Prisma's update bumps @updatedAt). verifiedPurchase, status, isPublished, content,
// reviewer, product and store are never written, and nothing that computes trust figures,
// certification or badges reads either column (they read verifiedPurchase).
//
//   order_backed   the review matches completed review requests created from Shopify orders
//                  (same store, product and email, reviewed within ten minutes of the review)
//                  that all name the same order
//   legacy_seeded  no such request: seeded data, or the admin checkbox that existed until
//                  2026-12-12. The label says only that no evidence was recorded.
// A review whose matching requests name different orders is ambiguous, and the script stops.
//
// SAFETY
//
//   --apply needs --expect <total> and --expect-order-backed <n>; the run stops if the plan
//   differs. A JSON backup of every affected review's full row, the stores' verified figures
//   and their certification rows is written before the first write. All writes run in one
//   transaction; each must change exactly one row or the whole transaction rolls back.
//   Afterwards every affected row is compared column by column with the backup, and the
//   verified figures and certification rows with their earlier values.
//   Re-running finds nothing to do (it only touches verificationSource IS NULL).
//
// USAGE
//
//   node scripts/backfill-verification-source.mjs                      dry run, every store
//   node scripts/backfill-verification-source.mjs --apply --expect 71 --expect-order-backed 7 --backup <file>
//   node scripts/backfill-verification-source.mjs --restore <file> [--dry-run]
//       Sets the two columns back to null on exactly the reviews in <file>, only where they still
//       hold the value this script wrote; --dry-run counts what it would reset.
//
// Refuses a non-local database unless --allow-remote is passed (production is reachable only
// from inside the Railway container, so that is always a deliberate act after a dry run).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

import { PrismaClient } from "@prisma/client";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? null : args[index + 1] ?? null;
};

const APPLY = flag("--apply");
const DRY = flag("--dry-run");
const BACKUP = option("--backup");
const RESTORE = option("--restore");
const EXPECT = option("--expect");
const EXPECT_ORDER = option("--expect-order-backed");
const MATCH_WINDOW_MS = 10 * 60 * 1000;
const LABELLED = ["verificationSource", "verifiedOrderId"];

const url = process.env.DATABASE_URL || "";
const host = url.match(/@([^:/?]+)/)?.[1] ?? "";
if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flag("--allow-remote")) {
  console.error(`Refusing to run: DATABASE_URL points at "${host || "an unparseable host"}". Pass --allow-remote only after a dry run.`);
  process.exit(2);
}
if (APPLY && RESTORE) fail("--apply and --restore are separate operations; pass one.");
if (APPLY && (!BACKUP || EXPECT === null || EXPECT_ORDER === null)) {
  fail("--apply needs --backup <file>, --expect <total> and --expect-order-backed <n>.");
}
if (APPLY && existsSync(BACKUP)) fail(`Refusing to overwrite an existing backup: ${BACKUP}`);

function fail(message) {
  console.error(`STOP: ${message}`);
  process.exit(2);
}

const prisma = new PrismaClient();

// Stable, comparable text for a row: dates as ISO strings, keys sorted.
function canonical(row) {
  const out = {};
  for (const key of Object.keys(row).sort()) {
    const value = row[key];
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const withoutLabels = (row) => Object.fromEntries(Object.entries(canonical(row)).filter(([key]) => !LABELLED.includes(key)));

// The figures a shopper or the certification can see, per store. Must not move.
async function trustFigures(storeIds) {
  const figures = {};
  for (const storeId of storeIds) {
    const verified = await prisma.review.findMany({
      where: { storeId, verifiedPurchase: true, deletedAt: null, archivedAt: null },
      select: { status: true, rating: true },
    });
    const published = verified.filter((review) => review.status === "APPROVED");
    const certification = await prisma.trustCertification.findUnique({ where: { storeId } });
    figures[storeId] = {
      verified: verified.length,
      publishedVerified: published.length,
      publishedVerifiedRatingSum: published.reduce((sum, review) => sum + review.rating, 0),
      // Status and figures, not timestamps: the daily recheck may touch lastCheckedAt while
      // this runs, which is not a change this script made.
      certification: certification
        ? {
            status: certification.status,
            verifiedReviewCount: certification.verifiedReviewCount,
            verifiedAverageRating: certification.verifiedAverageRating,
            reviewPracticesPercent: certification.reviewPracticesPercent,
            paused: certification.paused,
            everCertified: certification.everCertified,
          }
        : null,
    };
  }
  return figures;
}

// ------------------------------------------------------------------------------------ verify
//
//   --verify <file> --state labelled   every row equals its backup except the two labels,
//                                      which hold the planned values
//   --verify <file> --state restored   every row equals its backup exactly
const VERIFY = option("--verify");
if (VERIFY) {
  const state = option("--state");
  if (state !== "labelled" && state !== "restored") fail("--verify needs --state labelled|restored.");
  const backup = JSON.parse(readFileSync(VERIFY, "utf8"));
  const rows = await prisma.review.findMany({ where: { id: { in: backup.planned.map((p) => p.id) } } });
  const byId = new Map(backup.rows.map((row) => [row.id, row]));
  const problems = [];
  for (const row of rows) {
    const before = byId.get(row.id);
    const item = backup.planned.find((p) => p.id === row.id);
    if (state === "restored") {
      if (digest(canonical(row)) !== digest(before)) problems.push(`${row.id} differs from its backup`);
    } else {
      if (digest(withoutLabels(row)) !== digest(Object.fromEntries(Object.entries(before).filter(([key]) => !LABELLED.includes(key))))) {
        problems.push(`${row.id}: a column other than the labels differs from its backup`);
      }
      if (row.verificationSource !== item.source || (row.verifiedOrderId ?? null) !== (item.orderId ?? null)) problems.push(`${row.id}: labels not as planned`);
    }
  }
  const figures = await trustFigures([...new Set(backup.planned.map((p) => p.storeId))]);
  for (const [storeId, value] of Object.entries(figures)) {
    if (digest(value) !== digest(backup.figures[storeId])) problems.push(`store ${storeId}: trust figures or certification differ from the backup`);
  }
  await prisma.$disconnect();
  console.log(`VERIFY ${state}: ${rows.length} of ${backup.planned.length} rows read, ${problems.length} problems.`);
  if (problems.length) {
    console.error(problems.slice(0, 20).join("\n"));
    process.exit(1);
  }
  process.exit(0);
}

// ------------------------------------------------------------------------------------ restore

if (RESTORE) {
  const backup = JSON.parse(readFileSync(RESTORE, "utf8"));
  const planned = backup.planned;
  let resettable = 0;
  for (const item of planned) {
    const row = await prisma.review.findUnique({ where: { id: item.id }, select: { verificationSource: true, verifiedOrderId: true } });
    if (row && row.verificationSource === item.source && (row.verifiedOrderId ?? null) === (item.orderId ?? null)) resettable += 1;
  }
  console.log(`RESTORE ${DRY ? "DRY RUN" : ""} — ${resettable} of ${planned.length} reviews still hold the labels from ${RESTORE}`);
  if (!DRY) {
    await prisma.$transaction(
      planned.map(
        (item) => prisma.$executeRaw`UPDATE "Review" SET "verificationSource" = NULL, "verifiedOrderId" = NULL
          WHERE "id" = ${item.id} AND "verificationSource" = ${item.source}`,
      ),
    );
    console.log("Restored.");
  }
  await prisma.$disconnect();
  process.exit(0);
}

// ------------------------------------------------------------------------------------- plan

const stores = await prisma.store.findMany({ select: { id: true, slug: true } });
const planned = [];
const ambiguous = [];
const perStore = {};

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
    const matches = email
      ? requests.filter(
          (request) =>
            request.productId === review.productId &&
            (request.email || "").toLowerCase() === email &&
            Math.abs(request.reviewedAt.getTime() - review.createdAt.getTime()) < MATCH_WINDOW_MS,
        )
      : [];
    const orders = [...new Set(matches.map((match) => match.shopifyOrderId))];
    if (orders.length > 1) {
      ambiguous.push({ id: review.id, store: store.slug, orders: orders.length });
      continue;
    }
    const source = orders.length === 1 ? "order_backed" : "legacy_seeded";
    counts[source] += 1;
    planned.push({ id: review.id, storeId: store.id, store: store.slug, source, orderId: orders[0] ?? null });
  }
  perStore[store.slug] = counts;
  console.log(`${store.slug.padEnd(40)} order_backed=${counts.order_backed} legacy_seeded=${counts.legacy_seeded}`);
}

const orderBacked = planned.filter((p) => p.source === "order_backed").length;
console.log(`\nPlan: ${planned.length} reviews (${orderBacked} order_backed, ${planned.length - orderBacked} legacy_seeded). Ambiguous: ${ambiguous.length}.`);

if (ambiguous.length > 0) {
  console.log(JSON.stringify(ambiguous));
  fail("ambiguous evidence; nothing written.");
}

if (!APPLY) {
  await prisma.$disconnect();
  console.log("DRY RUN: nothing written.");
  process.exit(0);
}

// ------------------------------------------------------------------------------------ apply

if (planned.length !== Number(EXPECT) || orderBacked !== Number(EXPECT_ORDER)) {
  fail(`plan is ${planned.length} / ${orderBacked} order_backed, expected ${EXPECT} / ${EXPECT_ORDER}; nothing written.`);
}

const ids = planned.map((p) => p.id);
const storeIds = [...new Set(planned.map((p) => p.storeId))];
const beforeRows = await prisma.review.findMany({ where: { id: { in: ids } } });
if (beforeRows.length !== ids.length) fail("an affected review could not be read; nothing written.");
const beforeFigures = await trustFigures(storeIds);

writeFileSync(
  BACKUP,
  JSON.stringify(
    {
      takenAt: new Date().toISOString(),
      planned,
      perStore,
      rows: beforeRows.map(canonical),
      rowsDigest: digest(beforeRows.map(canonical).sort((a, b) => a.id.localeCompare(b.id))),
      figures: beforeFigures,
    },
    null,
    2,
  ),
);
console.log(`Backup of ${beforeRows.length} full review rows, ${storeIds.length} stores' figures written to ${BACKUP}`);

// One transaction. Each statement is guarded so it can only label a still-unlabelled verified
// review, and must change exactly one row; any other count throws and rolls everything back.
await prisma.$transaction(async (tx) => {
  for (const item of planned) {
    const changed = await tx.$executeRaw`UPDATE "Review"
      SET "verificationSource" = ${item.source}, "verifiedOrderId" = ${item.orderId}
      WHERE "id" = ${item.id} AND "verifiedPurchase" = true AND "verificationSource" IS NULL`;
    if (changed !== 1) throw new Error(`review ${item.id} changed ${changed} rows, expected 1; rolled back.`);
  }
});

// -------------------------------------------------------------------------------- verify

const afterRows = await prisma.review.findMany({ where: { id: { in: ids } } });
const beforeById = new Map(beforeRows.map((row) => [row.id, row]));
const problems = [];
for (const row of afterRows) {
  const item = planned.find((p) => p.id === row.id);
  if (digest(withoutLabels(row)) !== digest(withoutLabels(beforeById.get(row.id)))) problems.push(`${row.id}: a column other than the labels changed`);
  if (row.verificationSource !== item.source || (row.verifiedOrderId ?? null) !== (item.orderId ?? null)) problems.push(`${row.id}: labels not as planned`);
  if (row.verifiedPurchase !== true) problems.push(`${row.id}: verifiedPurchase changed`);
}
const afterFigures = await trustFigures(storeIds);
for (const storeId of storeIds) {
  if (digest(afterFigures[storeId]) !== digest(beforeFigures[storeId])) problems.push(`store ${storeId}: trust figures or certification row changed`);
}
const remaining = await prisma.review.count({ where: { verifiedPurchase: true, verificationSource: null } });

await prisma.$disconnect();

console.log(`\nVerified ${afterRows.length} rows. Unlabelled verified reviews remaining: ${remaining}.`);
for (const storeId of storeIds) {
  const f = afterFigures[storeId];
  console.log(`store ${storeId}: verified=${f.verified} publishedVerified=${f.publishedVerified} certification=${f.certification ? f.certification.status : "none"} (unchanged)`);
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  fail(`post-update check failed; restore with --restore ${BACKUP}`);
}
console.log("All post-update checks passed.");
