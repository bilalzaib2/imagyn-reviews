import { data, Form, isRouteErrorResponse, useActionData, useLoaderData, useNavigation, useRouteError } from "react-router";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

import prisma from "../db.server";
import { confirmReviewEmail, verifyConfirmationToken, type ConfirmationOutcome } from "../services/reviewVerification.server";
import { Button } from "../components/ui/Button";
import styles from "../styles/review-link.module.css";

// Public, unauthenticated on purpose: reached only from the confirmation email a storefront
// reviewer receives (reviewVerification.server.ts). GET only validates the link and shows a
// button; the POST confirms. Mail-security scanners open every link in an inbound email, so a
// GET that confirmed would confirm reviews nobody looked at. Same split as unsubscribe.tsx.

function readParams(url: URL): { reviewId: string; token: string } | null {
  const reviewId = url.searchParams.get("review");
  const token = url.searchParams.get("token");
  return reviewId && token ? { reviewId, token } : null;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const params = readParams(new URL(request.url));
  const review = params
    ? await prisma.review.findUnique({
        where: { id: params.reviewId },
        select: {
          reviewerEmail: true,
          verifiedPurchase: true,
          emailConfirmedAt: true,
          deletedAt: true,
          productTitle: true,
          product: { select: { name: true } },
          store: { select: { name: true } },
        },
      })
    : null;

  if (!params || !review || review.deletedAt || !review.reviewerEmail || !verifyConfirmationToken(params.reviewId, review.reviewerEmail, params.token)) {
    throw data({ reason: "invalid_link" }, { status: 400 });
  }

  return {
    storeName: review.store.name,
    productName: review.product?.name ?? review.productTitle ?? "your purchase",
    alreadyVerified: review.verifiedPurchase,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const params = readParams(new URL(request.url));
  if (!params) return { outcome: "invalid" as ConfirmationOutcome };
  return { outcome: await confirmReviewEmail(params.reviewId, params.token) };
};

const OUTCOME_COPY: Record<ConfirmationOutcome, { title: string; message: (store: string) => string }> = {
  verified: {
    title: "Your review is confirmed",
    message: (store) => `It matches your order from ${store}, so it shows the Verified Buyer mark. Thank you.`,
  },
  already_verified: {
    title: "Your review is already confirmed",
    message: () => "There is nothing more to do. Thank you.",
  },
  confirmed: {
    title: "Your email is confirmed",
    message: (store) =>
      `We couldn't find a recent order from ${store} with this email that includes this product, so the review isn't marked Verified Buyer. ${store} can still publish it.`,
  },
  order_already_used: {
    title: "Your email is confirmed",
    message: () => "This order already verifies another review of the same product, so this one isn't marked Verified Buyer.",
  },
  unavailable: {
    title: "We couldn't check your order just now",
    message: () => "Your email is confirmed. Please open the link from your email again in a little while to finish.",
  },
  invalid: {
    title: "Link not valid",
    message: () => "This confirmation link isn't valid.",
  },
};

export default function ConfirmReviewPage() {
  const { storeName, productName, alreadyVerified } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const outcome: ConfirmationOutcome | null = actionData?.outcome ?? (alreadyVerified ? "already_verified" : null);

  if (outcome) {
    const copy = OUTCOME_COPY[outcome];
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.status} role="status">
            <h1 className={styles.title}>{copy.title}</h1>
            <p className={styles.message}>{copy.message(storeName)}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>{storeName}</p>
        <h1 className={styles.title}>Confirm your review</h1>
        <p className={styles.message}>
          Confirm your review of {productName}. We&apos;ll check your email against your orders from {storeName}.
        </p>
        <Form method="post">
          <Button type="submit" variant="primary" disabled={isSubmitting}>
            {isSubmitting ? "Confirming…" : "Confirm my review"}
          </Button>
        </Form>
      </div>
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.status}>
          <h1 className={styles.title}>{isRouteErrorResponse(error) ? "Link not valid" : "Something went wrong"}</h1>
          <p className={styles.message}>
            {isRouteErrorResponse(error)
              ? "This confirmation link isn't valid. It may have been copied incompletely."
              : "Please try again in a moment."}
          </p>
        </div>
      </div>
    </div>
  );
}
