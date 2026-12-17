// "Verify imported reviews against your orders" — the import page's verification step.
//
// Imported reviews arrive unverified. This checks each reviewer's email against the store's own
// Shopify orders (importVerification.server.ts) one chunk at a time, posting the returned cursor
// back until every email has been checked, and adds the chunks up into one result. It starts by
// itself after an import, and can be run again at any time: a second run only looks at reviews
// still unverified, so it never verifies anything twice.
import { useEffect, useRef, useState } from "react";
import { useFetcher, useRevalidator } from "react-router";

import type { ImportVerificationProgress } from "../../services/importVerification.server";
import styles from "../../styles/app.import.next.module.css";

type VerifyActionData =
  | { ok: true; intent: "verifyImported"; progress: ImportVerificationProgress }
  | { ok: false; intent: string; error: string };

type Totals = Omit<ImportVerificationProgress, "nextCursor" | "totalEmails"> & { totalEmails: number };

const EMPTY: Totals = {
  totalEmails: 0,
  emailsChecked: 0,
  reviewsChecked: 0,
  verified: 0,
  noMatchingOrder: 0,
  beyondOrderWindow: 0,
  orderAlreadyUsed: 0,
  lookupFailed: 0,
};

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);
const reviewsWord = (count: number) => `review${count === 1 ? "" : "s"}`;

export function ImportVerificationSection({
  unverifiedImported,
  autoStartKey,
}: {
  /** Imported reviews with an email that are not verified yet, from the loader. */
  unverifiedImported: number;
  /** Changes when an import completes; a new value starts a run by itself. */
  autoStartKey: string | null;
}) {
  const fetcher = useFetcher<VerifyActionData>();
  const revalidator = useRevalidator();
  const [totals, setTotals] = useState<Totals | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef<unknown>(null);

  const submitChunk = (cursor: string | null) => {
    const formData = new FormData();
    formData.append("_intent", "verifyImported");
    if (cursor) formData.append("cursor", cursor);
    fetcher.submit(formData, { method: "post" });
  };

  const start = () => {
    setTotals({ ...EMPTY });
    setError(null);
    setRunning(true);
    submitChunk(null);
  };

  useEffect(() => {
    if (autoStartKey) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartKey]);

  useEffect(() => {
    const data = fetcher.data;
    if (fetcher.state !== "idle" || !data || data === handled.current || !running) return;
    handled.current = data;

    if (!data.ok) {
      setError(data.error);
      setRunning(false);
      revalidator.revalidate();
      return;
    }
    if (data.intent !== "verifyImported") return;

    const { nextCursor, totalEmails, ...chunk } = data.progress;
    setTotals((previous) => {
      const base = previous ?? { ...EMPTY };
      return {
        totalEmails: base.totalEmails || totalEmails,
        emailsChecked: base.emailsChecked + chunk.emailsChecked,
        reviewsChecked: base.reviewsChecked + chunk.reviewsChecked,
        verified: base.verified + chunk.verified,
        noMatchingOrder: base.noMatchingOrder + chunk.noMatchingOrder,
        beyondOrderWindow: base.beyondOrderWindow + chunk.beyondOrderWindow,
        orderAlreadyUsed: base.orderAlreadyUsed + chunk.orderAlreadyUsed,
        lookupFailed: base.lookupFailed + chunk.lookupFailed,
      };
    });

    if (nextCursor) {
      submitChunk(nextCursor);
    } else {
      setRunning(false);
      // The Verified counts everywhere else read the database; refresh this page's own count.
      revalidator.revalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  if (!totals && unverifiedImported === 0) return null;

  return (
    <s-section heading="Verify imported reviews">
      <s-paragraph>
        An imported review gets the Verified Buyer mark only when its reviewer&apos;s email has an order in
        your store, placed before the review, for the same product. Cash on delivery orders count. A
        &quot;verified&quot; flag in the imported file is never enough on its own.
      </s-paragraph>

      {totals ? (
        <div className={styles.verifyResult} role="status" aria-live="polite">
          {running ? (
            <s-paragraph>
              Checking orders… {formatCount(totals.emailsChecked)} of {formatCount(totals.totalEmails)} customers
              checked so far.
            </s-paragraph>
          ) : (
            <s-banner tone={totals.verified > 0 ? "success" : "info"} heading={`${formatCount(totals.verified)} ${reviewsWord(totals.verified)} verified`}>
              <s-paragraph>
                {formatCount(totals.reviewsChecked)} imported {reviewsWord(totals.reviewsChecked)} checked against your
                orders.
              </s-paragraph>
            </s-banner>
          )}
          <ul className={styles.verifyList}>
            <li>
              <strong>{formatCount(totals.verified)}</strong> verified: a matching order was found.
            </li>
            <li>
              <strong>{formatCount(totals.noMatchingOrder)}</strong> without a matching order
              {totals.beyondOrderWindow > 0
                ? `. ${formatCount(totals.beyondOrderWindow)} of these were written more than 60 days ago, and Shopify only shows apps the last 60 days of orders, so their purchase may simply be out of view.`
                : "."}
            </li>
            {totals.orderAlreadyUsed > 0 ? (
              <li>
                <strong>{formatCount(totals.orderAlreadyUsed)}</strong> share an order that already verifies another
                review of the same product. One purchase verifies one review.
              </li>
            ) : null}
            {totals.lookupFailed > 0 ? (
              <li>
                <strong>{formatCount(totals.lookupFailed)}</strong> could not be checked because Shopify did not answer.
                They stay unverified; check again to retry them.
              </li>
            ) : null}
          </ul>
        </div>
      ) : (
        <s-paragraph color="subdued">
          {formatCount(unverifiedImported)} imported {reviewsWord(unverifiedImported)} with an email {unverifiedImported === 1 ? "has" : "have"}{" "}
          not been checked against your orders yet.
        </s-paragraph>
      )}

      {error ? (
        <s-banner tone="critical">
          <s-paragraph>{error}</s-paragraph>
        </s-banner>
      ) : null}

      <div className={styles.runActions}>
        <s-button variant="secondary" onClick={start} {...(running ? { loading: true, disabled: true } : {})}>
          {totals && !running ? "Check again" : "Check against orders"}
        </s-button>
      </div>
    </s-section>
  );
}
