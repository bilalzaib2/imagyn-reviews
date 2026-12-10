// Recomputes Product.averageRating / totalReviews / ratingNCount from the review table.
//
// WHY A BACKFILL IS NEEDED
//
// Until 2026-11-10, recalculateProductStats counted every live review regardless of
// moderation status, so these five columns included pending and rejected reviews. The fix
// changes what is written from that point on, but it cannot change rows already stored: a
// product whose reviews have not been touched since keeps its inflated figures indefinitely,
// and the merchant's product detail page keeps showing them.
//
// What reads these columns: the admin only — the Products list and product detail, and the
// "products with no reviews" counts. Every storefront widget, the JSON-LD and the public
// review site count approved reviews live, so shoppers never see the stored figures.
//
// USAGE
//
//   node scripts/backfill-product-review-stats.mjs [--shop <domain>]
//       Dry run. Read-only: reports which products diverge and by how much.
//
//   node scripts/backfill-product-review-stats.mjs --shop <domain> --apply --backup <file>
//       Writes. The current figures of every product that will change are saved to <file>
//       BEFORE the first write, and all updates run in one transaction. --shop is required:
//       a write never sweeps every store.
//
//   node scripts/backfill-product-review-stats.mjs --restore <file>
//       Puts the figures in <file> back, exactly, in one transaction.
//
// Refuses a non-local database unless --allow-remote is passed. Production's database is
// reachable only from inside the Railway container, so running this against it is always a
// deliberate act: `railway ssh`, then the command, by a human who has read the dry run.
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

const STAT_FIELDS = [
  "averageRating",
  "totalReviews",
  "rating5Count",
  "rating4Count",
  "rating3Count",
  "rating2Count",
  "rating1Count",
];

const url = process.env.DATABASE_URL || "";
const host = url.match(/@([^:/?]+)/)?.[1] ?? "";
if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flag("--allow-remote")) {
  console.error(
    `Refusing to run: DATABASE_URL points at "${host || "an unparseable host"}", not a local database. ` +
      "Pass --allow-remote only after reading this script and a dry run.",
  );
  process.exit(2);
}

if (APPLY && RESTORE) {
  console.error("--apply and --restore are separate operations; pass one.");
  process.exit(2);
}
if (APPLY && (!SHOP || !BACKUP)) {
  console.error("--apply needs --shop <domain> and --backup <file>: a write is scoped to one store and always reversible.");
  process.exit(2);
}
if (APPLY && existsSync(BACKUP)) {
  console.error(`Refusing to overwrite an existing backup: ${BACKUP}`);
  process.exit(2);
}

const prisma = new PrismaClient();

if (RESTORE) {
  const backup = JSON.parse(readFileSync(RESTORE, "utf8"));
  console.log(`RESTORING ${backup.products.length} products from ${RESTORE} (taken ${backup.takenAt}, ${backup.shop})\n`);
  await prisma.$transaction(
    backup.products.map((product) =>
      prisma.product.update({
        where: { id: product.id },
        data: Object.fromEntries(STAT_FIELDS.map((field) => [field, product[field]])),
      }),
    ),
  );
  for (const product of backup.products) console.log(`restored ${product.name}`);
  await prisma.$disconnect();
  process.exit(0);
}

let storeId = null;
if (SHOP) {
  // Store has no `shop` column: the myshopify domain is `domain`, set by getOrCreateStore.
  const store = await prisma.store.findFirst({ where: { domain: SHOP }, select: { id: true } });
  if (!store) {
    console.error(`No store with shop "${SHOP}".`);
    await prisma.$disconnect();
    process.exit(2);
  }
  storeId = store.id;
}

// Mirrors review.server.ts's LIVE_REVIEW plus the approved status — deliberately written out
// rather than imported, because importing review.server.ts would pull the whole Shopify/AI
// service graph into a maintenance script.
const PUBLIC_SCOPE = { deletedAt: null, archivedAt: null, status: "APPROVED" };

const products = await prisma.product.findMany({
  where: storeId ? { storeId } : {},
  select: { id: true, name: true, ...Object.fromEntries(STAT_FIELDS.map((field) => [field, true])) },
});

console.log(`${APPLY ? "APPLYING" : "DRY RUN"} — ${products.length} products${SHOP ? ` of ${SHOP}` : ""} in ${host}\n`);

const planned = [];

for (const product of products) {
  const [totalReviews, aggregate, groups] = await Promise.all([
    prisma.review.count({ where: { productId: product.id, ...PUBLIC_SCOPE } }),
    prisma.review.aggregate({ where: { productId: product.id, ...PUBLIC_SCOPE }, _avg: { rating: true } }),
    prisma.review.groupBy({
      by: ["rating"],
      where: { productId: product.id, ...PUBLIC_SCOPE },
      _count: { rating: true },
    }),
  ]);

  const byRating = new Map(groups.map((g) => [g.rating, g._count.rating]));
  const next = {
    totalReviews,
    averageRating: Number((aggregate._avg.rating ?? 0).toFixed(1)),
    rating5Count: byRating.get(5) ?? 0,
    rating4Count: byRating.get(4) ?? 0,
    rating3Count: byRating.get(3) ?? 0,
    rating2Count: byRating.get(2) ?? 0,
    rating1Count: byRating.get(1) ?? 0,
  };

  const changes = Object.entries(next).filter(([key, value]) => product[key] !== value);
  if (changes.length === 0) continue;

  planned.push({ product, next });
  console.log(
    `${product.name.slice(0, 44).padEnd(46)} ` +
      changes.map(([key, value]) => `${key}: ${product[key]} -> ${value}`).join(", "),
  );
}

if (APPLY && planned.length > 0) {
  // The backup is on disk before anything is written, so a failure part-way leaves a file
  // that restores whatever the transaction did manage — which, being one transaction, is
  // nothing or everything.
  writeFileSync(
    BACKUP,
    JSON.stringify({ takenAt: new Date().toISOString(), shop: SHOP, products: planned.map(({ product }) => product) }, null, 2),
  );
  console.log(`\nBackup of ${planned.length} products written to ${BACKUP}`);

  await prisma.$transaction(
    planned.map(({ product, next }) => prisma.product.update({ where: { id: product.id }, data: next })),
  );
}

await prisma.$disconnect();

console.log(`\n${planned.length} of ${products.length} products ${APPLY ? "updated" : "would change"}.`);
if (!APPLY && planned.length > 0) {
  console.log("Re-run with --shop <domain> --apply --backup <file> to write these figures.");
}
