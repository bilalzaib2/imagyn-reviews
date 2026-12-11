// Shared between the server service and any client that renders a question, so neither
// imports the other's module graph. Mirrors review.shared.ts.

export const QuestionStatus = {
  PENDING: "PENDING",
  PUBLISHED: "PUBLISHED",
  REJECTED: "REJECTED",
} as const;

export type QuestionStatus = (typeof QuestionStatus)[keyof typeof QuestionStatus];

/** The three merchant-facing views, matching the benchmark's tabs. */
export const QUESTION_TABS = [
  { id: "", label: "All questions" },
  { id: "answered", label: "With answers" },
  { id: "unanswered", label: "Without answers" },
] as const;

export type QuestionTabId = (typeof QUESTION_TABS)[number]["id"];

/** Maps a tab id to the `answered` filter. undefined means "both". */
export function answeredFilterForTab(tab: string): boolean | undefined {
  if (tab === "answered") return true;
  if (tab === "unanswered") return false;
  return undefined;
}

/** What the merchant is told after saving an answer, including whether the asker was emailed. */
export function answerSavedMessage(email: "sent" | "no_email" | "unsubscribed" | "failed", askerName: string): string {
  switch (email) {
    case "sent":
      return `Answer published. We emailed ${askerName} your answer.`;
    case "unsubscribed":
      return `Answer published. ${askerName} unsubscribed from your store's emails, so they were not emailed.`;
    case "failed":
      return `Answer published, but the email to ${askerName} could not be sent.`;
    default:
      return "Answer saved and published.";
  }
}

/** The storefront on/off control, worded once for both renderings of the Questions screen. */
export function storefrontQuestionsCopy(enabled: boolean) {
  return {
    status: enabled ? "On" : "Off",
    summary: enabled
      ? "Shoppers can ask from the Questions tab in your Product Reviews block."
      : "Turn this on to add a Questions tab to the Product Reviews block on your product pages.",
    detail:
      "Questions stay hidden until you answer them; then the question and your answer are published together. A shopper who leaves an email is told when you answer.",
    buttonLabel: enabled ? "Turn off" : "Turn on",
  };
}

/** The line under the answer box. Promises an email only when one will actually be attempted. */
export function answerHint(question: { askerName: string; askerEmail: string | null; answeredAt: Date | string | null }): string {
  const base = "Saving publishes the question and your answer to the product page. Clearing the answer unpublishes it again.";
  return question.askerEmail && !question.answeredAt ? `${base} We'll email ${question.askerName} your answer.` : base;
}
