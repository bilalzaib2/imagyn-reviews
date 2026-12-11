// Every configuration destination in the app, in one list.
//
// The index that shipped hardcoded eight cards inline and left five real destinations
// (importing, email templates, brand, billing, support) reachable only from elsewhere. This is
// the whole set, grouped, with the keywords a merchant is likely to type for each.
//
// `href` values are checked against the real route files by
// tools/preview/e2e/settings-index.spec.ts, so a renamed route breaks a test rather than
// shipping a dead link.

export type SettingsGroupKey = "collecting" | "publishing" | "growth" | "storefront" | "account";

export interface SettingsEntry {
  key: string;
  title: string;
  description: string;
  href: string;
  group: SettingsGroupKey;
  /** Extra words a merchant might search for that are not already in the title or description. */
  keywords?: string[];
  /** Pro-gated. Presentation only — the real enforcement is server-side in permissions.ts. */
  requiresPro?: boolean;
}

export const SETTINGS_GROUPS: Array<{ key: SettingsGroupKey; label: string; description: string }> = [
  { key: "collecting", label: "Collecting reviews", description: "How and when you ask customers." },
  { key: "publishing", label: "Publishing & moderation", description: "What appears on your storefront." },
  { key: "growth", label: "Growth", description: "Incentives, referrals and search visibility." },
  { key: "storefront", label: "Storefront", description: "How reviews look where shoppers see them." },
  { key: "account", label: "Account", description: "Plan, billing and help." },
];

export const SETTINGS_ENTRIES: SettingsEntry[] = [
  {
    key: "requests",
    title: "Request scheduling",
    description: "Set when review requests and reminders are sent.",
    href: "/app/settings/requests",
    group: "collecting",
    keywords: ["automation", "delay", "reminder", "follow up", "timing"],
  },
  {
    key: "email-studio",
    title: "Email templates",
    description: "Edit the request and reminder emails, sender identity and branding.",
    href: "/app/email-studio",
    group: "collecting",
    keywords: ["sender", "from address", "subject", "wording", "studio"],
  },
  {
    key: "import",
    title: "Import reviews",
    description: "Bring reviews across from Judge.me, Loox, Stamped, AliReviews or a CSV, with a dry run first.",
    href: "/app/settings/import",
    group: "collecting",
    keywords: ["migrate", "csv", "judge.me", "loox", "stamped", "alireviews", "upload"],
  },
  {
    key: "moderation",
    title: "Publishing & moderation",
    description: "Control which reviews appear on your store, and what gets held automatically.",
    href: "/app/settings/moderation",
    group: "publishing",
    keywords: ["approve", "reject", "auto-publish", "rules", "spam", "profanity"],
  },
  {
    key: "productGroups",
    title: "Product groups",
    description: "Group products that are the same item — colour or size variants — so reviews show on all of them.",
    href: "/app/settings/productGroups",
    group: "publishing",
    keywords: ["variants", "colour", "color", "size", "share reviews", "merge"],
  },
  {
    key: "rewards",
    title: "Review rewards",
    description: "Reward customers for leaving reviews.",
    href: "/app/settings/rewards",
    group: "growth",
    keywords: ["discount", "incentive", "points", "thank you"],
  },
  {
    key: "coupons",
    title: "Coupons",
    description: "Create standalone campaigns and issue real Shopify discount codes.",
    href: "/app/settings/coupons",
    group: "growth",
    keywords: ["discount code", "promotion", "campaign", "voucher"],
  },
  {
    key: "referrals",
    title: "Referrals",
    description: "Reward customers for bringing in new buyers.",
    href: "/app/settings/referrals",
    group: "growth",
    keywords: ["refer a friend", "advocate", "share"],
  },
  {
    key: "seo",
    title: "Google, SEO & AI",
    description: "Search visibility, the Google Shopping review feed, AI review intelligence and where reviews are distributed.",
    href: "/app/settings/seo",
    group: "growth",
    keywords: ["rich snippets", "structured data", "schema", "json-ld", "feed", "merchant center"],
  },
  {
    key: "appearance",
    title: "Brand & appearance",
    description: "Match your storefront's colours, fonts and layout to your brand.",
    href: "/app/appearance",
    group: "storefront",
    keywords: ["theme", "colours", "colors", "fonts", "style", "design"],
  },
  {
    key: "trust",
    title: "Imagyn Certified",
    description: "Four requirements checked from your store data every day, and whether shoppers see the result.",
    href: "/app/settings/trust",
    group: "storefront",
    keywords: ["badge", "certified", "certification", "trust", "verified", "requirements"],
  },
  {
    key: "billing",
    title: "Plan & billing",
    description: "Compare plans, see what each one includes and change your subscription.",
    href: "/app/billing",
    group: "account",
    keywords: ["subscription", "upgrade", "downgrade", "price", "pro", "starter", "invoice"],
  },
  {
    key: "support",
    title: "Help & support",
    description: "Guides and a way to reach us.",
    href: "/app/support",
    group: "account",
    keywords: ["contact", "docs", "question", "problem"],
  },
];

/** Case-insensitive match across title, description and keywords. */
export function matchesSettingsQuery(entry: SettingsEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;

  return [entry.title, entry.description, ...(entry.keywords ?? [])]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}
