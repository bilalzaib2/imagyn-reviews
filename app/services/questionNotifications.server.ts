// Emails about storefront questions.
//
//   sendNewQuestionAlert       to the merchant, when a shopper asks. Uses the same switch and
//                              inbox as new-review alerts (Settings > Publishing & moderation,
//                              "Email me every new review and question").
//   sendQuestionAnsweredEmail  to the shopper, once, when their question is first answered.
//                              Only if they left an email, and never to an address that has
//                              unsubscribed from this store.
//
// Neither ever throws: a question that was saved, or an answer that was published, must not be
// reported as failed because an email could not be sent.
import prisma from "../db.server";
import { buildUnsubscribeUrl, emailSuppressionService } from "./emailSuppression.server";
import { isHeaderSafeAddress } from "./emailSenderIdentity.shared";
import { getEmailProvider } from "./notifications/provider.server";
import { buildNoticeEmail } from "./notifications/templates.server";
import { newSubmissionRecipient } from "./reviewNotifications.server";

function shopHandle(domain: string | null): string | null {
  return domain?.replace(/\.myshopify\.com$/, "") || null;
}

/** The Questions screen inside the Shopify admin. */
export function adminQuestionsUrl(domain: string | null): string {
  const handle = shopHandle(domain);
  return handle
    ? `https://admin.shopify.com/store/${handle}/apps/imagyn-reviews/app/questions`
    : `${(process.env.SHOPIFY_APP_URL || "https://app.imagyn.co").replace(/\/$/, "")}/app/questions`;
}

/** The product page the question was asked on. Shopify redirects the myshopify domain to the
 *  store's primary domain, so this works whichever domain the shopper used. */
export function storefrontProductUrl(domain: string, handle: string | null): string {
  return handle ? `https://${domain}/products/${encodeURIComponent(handle)}` : `https://${domain}`;
}

function quote(text: string, max = 280): string {
  const trimmed = text.trim();
  return `“${trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed}”`;
}

export async function sendNewQuestionAlert(storeId: string, questionId: string): Promise<boolean> {
  try {
    const question = await prisma.question.findFirst({
      where: { id: questionId, storeId, deletedAt: null },
      select: {
        askerName: true,
        askerEmail: true,
        body: true,
        productTitle: true,
        store: {
          select: { name: true, domain: true, newReviewNotifyEnabled: true, newReviewNotifyEmail: true, contactEmail: true },
        },
      },
    });
    if (!question) return false;

    const to = newSubmissionRecipient(question.store);
    if (!to) return false;

    const product = question.productTitle || "a product";
    const email = await buildNoticeEmail(`New question about ${product}`, {
      eyebrow: question.store.name,
      heading: `New question about ${product}`,
      preview: `${question.askerName} asked a question on your storefront.`,
      paragraphs: [
        `${question.askerName} asked: ${quote(question.body)}`,
        "It is not shown on your storefront. When you answer it, the question and your answer are published on the product page.",
      ],
      buttonLabel: "Answer the question",
      buttonUrl: adminQuestionsUrl(question.store.domain),
    });

    // Reply-To the asker, as with new-review alerts, so a merchant can also answer privately.
    // The address is never put in the body.
    const replyTo = isHeaderSafeAddress(question.askerEmail) ? question.askerEmail : null;
    await getEmailProvider().sendEmail({
      to,
      ...email,
      ...(replyTo ? { replyTo } : {}),
      tags: { email_type: "question_new" },
    });
    return true;
  } catch (error) {
    console.error(`[questions] new-question alert failed for ${questionId}:`, error instanceof Error ? error.message : error);
    return false;
  }
}

export type AnsweredEmailOutcome = "sent" | "no_email" | "unsubscribed" | "failed";

export async function sendQuestionAnsweredEmail(storeId: string, questionId: string): Promise<AnsweredEmailOutcome> {
  try {
    const question = await prisma.question.findFirst({
      where: { id: questionId, storeId, deletedAt: null },
      select: {
        askerName: true,
        askerEmail: true,
        body: true,
        answer: true,
        productTitle: true,
        product: { select: { name: true, handle: true } },
        store: { select: { name: true, domain: true, slug: true } },
      },
    });
    if (!question?.answer) return "failed";

    const to = question.askerEmail?.trim() || "";
    if (!isHeaderSafeAddress(to)) return "no_email";
    if (await emailSuppressionService.isSuppressed(storeId, to)) return "unsubscribed";

    const productName = question.product?.name || question.productTitle || "your product";
    const productUrl = storefrontProductUrl(
      question.store.domain || `${question.store.slug}.myshopify.com`,
      question.product?.handle ?? null,
    );
    const unsubscribeUrl = buildUnsubscribeUrl(storeId, to);
    const email = await buildNoticeEmail(`Your question about ${productName} was answered`, {
      eyebrow: question.store.name,
      heading: "Your question was answered",
      preview: `${question.store.name} answered your question about ${productName}.`,
      paragraphs: [
        `You asked about ${productName}: ${quote(question.body)}`,
        `${question.store.name} answered: ${quote(question.answer, 1200)}`,
        "Your question and the answer are now shown on the product page.",
      ],
      buttonLabel: "See it on the product page",
      buttonUrl: productUrl,
      footnote: "You're receiving this because you asked a question and left your email address.",
      unsubscribeUrl,
    });

    await getEmailProvider().sendEmail({
      to,
      fromName: question.store.name,
      ...email,
      listUnsubscribeUrl: unsubscribeUrl,
      // One answered email per question: a retry, or a quick clear-and-answer-again, is a no-op
      // at the provider rather than a second email.
      idempotencyKey: `question-answered-${questionId}`,
      tags: { email_type: "question_answered" },
    });
    return "sent";
  } catch (error) {
    console.error(`[questions] answered email failed for ${questionId}:`, error instanceof Error ? error.message : error);
    return "failed";
  }
}
