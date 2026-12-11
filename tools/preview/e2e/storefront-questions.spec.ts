import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

import { getDefaultWidgetSettings } from "../../../app/services/widget.shared";
import { collectProblems } from "./support";

// Storefront Questions & Answers, in the real Product Reviews block.
//
// The page is built from the block's own Liquid (blocks/star_rating.liquid) and loads the real
// extension stylesheets and scripts, so what is tested is what a theme renders. Only the app
// proxy is replaced: /apps/reviews and /apps/reviews/questions answer from fixtures here.
//
// Nothing here talks to Shopify or a database.

// Playwright runs from the repository root (playwright.config.ts).
const EXTENSION = resolve(process.cwd(), "extensions/imagyn-review-widgets");
const LIQUID = readFileSync(`${EXTENSION}/blocks/star_rating.liquid`, "utf8");

/** The block's markup with Liquid removed: every `{% if %}` attribute (all of them "changed from
 *  default" overrides) dropped, the two ids it needs filled in, and its assets loaded. */
function blockHtml(): string {
  const stylesheets = [...LIQUID.matchAll(/\{\{ '([^']+\.css)' \| asset_url \| stylesheet_tag \}\}/g)].map((m) => m[1]);
  const scripts = [...LIQUID.matchAll(/<script src="\{\{ '([^']+\.js)' \| asset_url \}\}" defer><\/script>/g)].map((m) => m[1]);
  const start = LIQUID.indexOf('<div class="imagyn-ratings-section"');
  // The block's markup ends where its JSON-LD comment begins.
  const end = LIQUID.lastIndexOf("{% comment %}", LIQUID.indexOf("Server-rendered JSON-LD"));
  const markup = LIQUID.slice(start, end)
    .replace(/\{% comment %\}[\s\S]*?\{% endcomment %\}/g, "")
    .replace(/\{% if [\s\S]*?\{% endif %\}/g, "")
    .replace(/\{\{ block\.id \}\}/g, "b1")
    .replace(/\{\{ product\.id \}\}/g, "7797228798035")
    .replace(/\{\{[^}]*\}\}/g, "Ratings & Reviews");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Product</title><style>body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#1e1f1c}main{max-width:1100px;margin:0 auto;padding:24px 16px}</style>' +
    stylesheets.map((name) => `<link rel="stylesheet" href="/__assets/${name}">`).join("") +
    "</head><body><main><h1>Stoneware Mug</h1>" +
    markup +
    "</main>" +
    scripts.map((name) => `<script src="/__assets/${name}" defer></script>`).join("") +
    "</body></html>"
  );
}

const QUESTIONS = Array.from({ length: 12 }, (_, index) => ({
  id: `q_${index}`,
  askerName: ["Dana", "Sam", "Priya"][index % 3],
  body: index === 0 ? "Is it dishwasher safe?\nAnd microwave safe?" : `Question number ${index + 1}?`,
  answer: index === 0 ? "Yes to both — top rack in the dishwasher." : `Answer number ${index + 1}.`,
  answeredAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-30T00:00:00.000Z",
}));

interface Proxy {
  questionsEnabled: boolean;
  posts: Record<string, string>[];
  postStatus: number;
}

async function openProduct(page: Page, proxy: Proxy) {
  await page.route("**/__storefront/product", (route) => route.fulfill({ contentType: "text/html", body: blockHtml() }));
  await page.route("**/__assets/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    return route.fulfill({
      contentType: name.endsWith(".css") ? "text/css" : "application/javascript",
      body: readFileSync(`${EXTENSION}/assets/${name}`),
    });
  });
  await page.route("**/apps/reviews**", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith("/questions")) {
      if (request.method() === "POST") {
        const body = request.postDataBuffer()?.toString("latin1") ?? "";
        const fields: Record<string, string> = {};
        for (const match of body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)) fields[match[1]] = match[2];
        proxy.posts.push(fields);
        return route.fulfill({
          status: proxy.postStatus,
          contentType: "application/json",
          body: JSON.stringify(
            proxy.postStatus === 201
              ? { ok: true, question: { id: "q_new", status: "PENDING" }, notifyByEmail: Boolean(fields.askerEmail) }
              : { ok: false, error: "Too many questions from this connection. Please try again later." },
          ),
        });
      }
      const offset = Number(url.searchParams.get("offset")) || 0;
      const page = QUESTIONS.slice(offset, offset + 10);
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ok: true, enabled: true, storeName: "Verve Online", questions: page, total: QUESTIONS.length, hasMore: offset + page.length < QUESTIONS.length }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        summary: { averageRating: 4.5, totalReviews: 2, ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } },
        // What a store that never customised the widget is sent.
        widget: { type: "review-list", settings: getDefaultWidgetSettings("review-list") },
        permissions: { canUseAdvancedLayout: false },
        pagination: { offset: 0, limit: 10, total: 2, hasMore: false },
        questions: proxy.questionsEnabled ? { enabled: true, total: QUESTIONS.length } : { enabled: false, total: 0 },
        reviewForm: { policy: "everyone", confirmsEmail: false },
        appearance: null,
        aiSummary: null,
        customization: {},
        gallery: [],
        reviews: [
          { id: "r_1", reviewerName: "Ana", verifiedPurchase: true, rewarded: false, rating: 5, title: "Lovely", content: "Great mug.", createdAt: "2026-11-01T00:00:00.000Z", reply: null, repliedAt: null, helpfulCount: 0, notHelpfulCount: 0, myVote: null, media: [] },
          { id: "r_2", reviewerName: "Ben", verifiedPurchase: false, rewarded: false, rating: 4, title: null, content: "Good.", createdAt: "2026-10-01T00:00:00.000Z", reply: null, repliedAt: null, helpfulCount: 0, notHelpfulCount: 0, myVote: null, media: [] },
        ],
      }),
    });
  });
  await page.goto("/__storefront/product");
  await expect(page.locator(".imagyn-review-card, [data-imagyn-list] article, [data-imagyn-list] li").first()).toBeVisible();
}

function proxy(overrides: Partial<Proxy> = {}): Proxy {
  return { questionsEnabled: true, posts: [], postStatus: 201, ...overrides };
}

const tabs = (page: Page) => page.getByRole("tablist", { name: "Reviews and questions" });
const questionsTab = (page: Page) => page.getByRole("tab", { name: /Questions/ });
const reviewsTab = (page: Page) => page.getByRole("tab", { name: /Reviews/ });
// The review form has its own Name and Email fields, so every question-form lookup is scoped.
const askForm = (page: Page) => page.getByRole("form", { name: "Ask a question" });

test("a store that has not switched questions on looks exactly as before", async ({ page }) => {
  const problems = collectProblems(page);
  await openProduct(page, proxy({ questionsEnabled: false }));

  await expect(tabs(page)).toBeHidden();
  await expect(page.locator('[role="tabpanel"]')).toHaveCount(0);
  await expect(page.locator('[data-imagyn-qa-panel="reviews"]')).toBeVisible();
  await expect(page.locator('[data-imagyn-qa-panel="questions"]')).toBeHidden();
  expect(problems, problems.join("\n")).toEqual([]);
});

test("tabs follow the WAI-ARIA pattern: counts, arrow keys, Home and End", async ({ page }) => {
  const problems = collectProblems(page);
  await openProduct(page, proxy());

  await expect(tabs(page)).toBeVisible();
  await expect(reviewsTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(reviewsTab(page)).toHaveText(/Reviews\s*2/);
  await expect(questionsTab(page)).toHaveText(/Questions\s*12/);
  await expect(questionsTab(page)).toHaveAttribute("tabindex", "-1");

  await reviewsTab(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(questionsTab(page)).toBeFocused();
  await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: /Questions/ })).toBeVisible();
  await expect(page.locator('[data-imagyn-qa-panel="reviews"]')).toBeHidden();

  await page.keyboard.press("Home");
  await expect(reviewsTab(page)).toBeFocused();
  await page.keyboard.press("End");
  await expect(questionsTab(page)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(reviewsTab(page)).toHaveAttribute("aria-selected", "true");
  expect(problems, problems.join("\n")).toEqual([]);
});

test("shows answered questions a page at a time, and moves focus to the first new one", async ({ page }) => {
  await openProduct(page, proxy());
  await questionsTab(page).click();

  const items = page.locator(".imagyn-qa__item");
  await expect(items).toHaveCount(10);
  // Line breaks the shopper typed are kept, and both halves are labelled for screen readers.
  await expect(items.first()).toContainText("Question: Is it dishwasher safe?");
  await expect(items.first()).toContainText("Answer from Verve Online: Yes to both");
  await expect(items.first()).toContainText("Verve Online ·");

  await page.getByRole("button", { name: "Show more questions" }).click();
  await expect(items).toHaveCount(12);
  await expect(items.nth(10).locator(".imagyn-qa__text").first()).toBeFocused();
  await expect(page.getByRole("button", { name: "Show more questions" })).toBeHidden();
});

test("asking: validates, then sends with the bot checks, and says what happens next", async ({ page }) => {
  const sent = proxy();
  await openProduct(page, sent);
  await questionsTab(page).click();

  const ask = page.getByRole("button", { name: "Ask a question" });
  await ask.click();
  await expect(ask).toHaveAttribute("aria-expanded", "true");
  const name = askForm(page).getByLabel("Name");
  await expect(name).toBeFocused();

  // Nothing filled in: the first problem gets focus, and each field says what is wrong.
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Please enter your name.")).toBeVisible();
  await expect(page.getByText("Please write your question.")).toBeVisible();
  expect(sent.posts).toHaveLength(0);

  await name.fill("Dana");
  await askForm(page).getByLabel("Email (optional)").fill("dana@");
  await askForm(page).getByLabel("Your question").fill("Does it come in blue?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(askForm(page).getByLabel("Email (optional)")).toBeFocused();
  expect(sent.posts).toHaveLength(0);

  await askForm(page).getByLabel("Email (optional)").fill("dana@example.com");
  await page.getByRole("button", { name: "Send question" }).click();

  const status = page.getByRole("status").filter({ hasText: "Thanks, Dana" });
  await expect(status).toBeFocused();
  await expect(status).toContainText("appears here once it's answered. We'll email you when it is.");
  await expect(page.locator("[data-imagyn-qa-form]")).toBeHidden();
  await expect(ask).toHaveAttribute("aria-expanded", "false");

  expect(sent.posts).toHaveLength(1);
  expect(sent.posts[0]).toMatchObject({
    productId: "7797228798035",
    askerName: "Dana",
    askerEmail: "dana@example.com",
    body: "Does it come in blue?",
    website: "",
  });
  expect(Number(sent.posts[0].elapsedMs)).toBeGreaterThanOrEqual(0);
});

test("a refused question is explained and the form stays open with what was typed", async ({ page }) => {
  await openProduct(page, proxy({ postStatus: 429 }));
  await questionsTab(page).click();
  await page.getByRole("button", { name: "Ask a question" }).click();
  await askForm(page).getByLabel("Name").fill("Dana");
  await askForm(page).getByLabel("Your question").fill("Does it come in blue?");
  await page.getByRole("button", { name: "Send question" }).click();

  await expect(page.getByRole("alert")).toHaveText("Too many questions from this connection. Please try again later.");
  await expect(askForm(page).getByLabel("Your question")).toHaveValue("Does it come in blue?");
  await expect(page.getByRole("button", { name: "Send question" })).toBeEnabled();
});

test("Escape and Cancel close the form and return focus to Ask a question", async ({ page }) => {
  await openProduct(page, proxy());
  await questionsTab(page).click();
  const ask = page.getByRole("button", { name: "Ask a question" });

  await ask.click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-imagyn-qa-form]")).toBeHidden();
  await expect(ask).toBeFocused();

  await ask.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeFocused();
});

test("Write a review always opens the review form in view, from either tab", async ({ page }) => {
  await openProduct(page, proxy());
  await questionsTab(page).click();

  await page.evaluate(() => document.dispatchEvent(new CustomEvent("imagyn:write-review-toggle")));

  await expect(reviewsTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-imagyn-form]")).toBeVisible();
});

for (const width of [320, 390, 768, 1280]) {
  test(`fits ${width}px without horizontal scroll, with the form open, and passes axe`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openProduct(page, proxy());
    await questionsTab(page).click();
    await page.getByRole("button", { name: "Ask a question" }).click();
    await expect(page.locator(".imagyn-qa__item").first()).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${overflow}px of horizontal overflow`).toBeLessThanOrEqual(1);

    const results = await new AxeBuilder({ page }).include(".imagyn-reviews").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.help} (${violation.nodes.length} node(s))`);
    expect(blocking, blocking.join("\n")).toEqual([]);
  });
}
