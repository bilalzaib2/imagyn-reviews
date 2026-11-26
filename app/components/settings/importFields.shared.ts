// The importer's column mapping, grouped.
//
// The screen that shipped listed all twenty mappable fields in one flat table, every row a
// select, with "Rating" and "Review content" — the only two that can fail an import — sitting
// in the middle of eighteen optional ones. A merchant fixing a rejected file had to find them.
//
// Same twenty fields, same keys, in four groups. The two required ones are always open; the
// rest collapse. Nothing is removed: importFields.test.ts checks this list against the
// importer's own HeaderOverrides type, so a field the importer accepts can never quietly stop
// being mappable here.

export interface ImportFieldGroup {
  key: string;
  label: string;
  description: string;
  /** Open on arrival rather than collapsed. Only the group an import can fail without. */
  alwaysOpen?: boolean;
  fields: Array<{ key: string; label: string; hint?: string }>;
}

export const IMPORT_FIELD_GROUPS: ImportFieldGroup[] = [
  {
    key: "required",
    label: "Required",
    description: "An import cannot run without these two.",
    alwaysOpen: true,
    fields: [
      { key: "rating", label: "Rating", hint: "A number from 1 to 5." },
      { key: "content", label: "Review content", hint: "The body of the review." },
    ],
  },
  {
    key: "product",
    label: "Matching reviews to products",
    description:
      "Whichever of these your file has. They are tried in order of reliability — an ID or handle matches " +
      "exactly, a title only matches by similarity.",
    fields: [
      { key: "productId", label: "Shopify product ID" },
      { key: "variantId", label: "Variant ID" },
      { key: "productHandle", label: "Product handle" },
      { key: "sku", label: "SKU" },
      { key: "productUrl", label: "Product URL" },
      { key: "productSlug", label: "Product slug" },
      { key: "product", label: "Product title", hint: "Matched by similarity, so check the result." },
    ],
  },
  {
    key: "review",
    label: "Review details",
    description: "Everything else the review itself carries.",
    fields: [
      { key: "title", label: "Review title" },
      { key: "reviewerName", label: "Reviewer name" },
      { key: "reviewerEmail", label: "Reviewer email" },
      { key: "reviewerLocation", label: "Reviewer location" },
      { key: "verifiedPurchase", label: "Verified purchase" },
      { key: "createdAt", label: "Review date" },
      { key: "status", label: "Status", hint: "Only used when you keep the source's own statuses." },
      { key: "externalId", label: "External ID", hint: "Used to spot rows you have already imported." },
    ],
  },
  {
    key: "extras",
    label: "Replies and photos",
    description: "Imported alongside the review when your file has them.",
    fields: [
      { key: "reply", label: "Merchant reply" },
      { key: "repliedAt", label: "Reply date" },
      { key: "mediaUrls", label: "Photo URLs", hint: "Stored as links; the images are not copied." },
    ],
  },
];

/** Every mappable field key, in the order the groups present them. */
export const IMPORT_FIELD_KEYS: string[] = IMPORT_FIELD_GROUPS.flatMap((group) =>
  group.fields.map((field) => field.key),
);

/** The two the importer rejects a file for missing. Mirrors reviewImportExport.server.ts. */
export const IMPORT_REQUIRED_FIELDS = ["rating", "content"] as const;

/** Merchant-facing label for a field key, for error copy that names the field. */
export function importFieldLabel(key: string): string {
  for (const group of IMPORT_FIELD_GROUPS) {
    const field = group.fields.find((entry) => entry.key === key);
    if (field) return field.label;
  }
  return key;
}
