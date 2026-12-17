// Coupons, rebuilt on Polaris web components.
//
// WHAT CHANGED
//
//  1. A fixed-amount coupon was rendered as `$12.00 off`. Nothing in this loader knows the
//     store's currency — CouponRecord has no currency field — so the dollar sign was a guess,
//     wrong for every store that does not price in dollars, and wrong about money. The amount
//     is now stated without a symbol, with the currency named in words once.
//  2. "End" asked through window.confirm: a browser dialog, inside an iframe, for the one
//     irreversible action on the screen. It is an s-modal, and it still says what Pause is
//     for. Pause stays unconfirmed, because it is reversible.
//  3. "More options" was a checkbox that revealed three fields. A disclosure is a disclosure.
//  4. Creating a campaign came first and the campaigns came second, so a merchant arriving to
//     check on a live campaign read a seven-field form first. The campaigns are now first and
//     the form is a section below them.
//
// WHAT DID NOT CHANGE
//
// Five intents — create, setStatus, issue, revokeRedemption, checkUsage — plus deleteDraft for a
// campaign that never reached Shopify (it used to offer only "End"), with the same field
// names, and the same honest handling of a usage check Shopify cannot answer: it is reported
// as a failure rather than as "0 uses", which would be a fabricated fact about revenue.
import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { Table, type TableColumn } from "../ui/Table";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import type {
  CouponDiscountType,
  CouponEligibility,
  CouponRecord,
  CouponStatus,
  RedemptionRecord,
} from "../../services/coupons.server";
import styles from "../../styles/app.settings-form.next.module.css";

const END_MODAL = "coupons-end-modal";

/** Exactly what app/routes/app.settings.coupons.tsx's loader returns. */
export interface CouponsScreenData {
  coupons: CouponRecord[];
  redemptionsByCoupon: Record<string, RedemptionRecord[]>;
  storeDomain: string;
}

type CouponsActionData = { ok: boolean; error?: string; message?: string };

const STATUS_TONE: Record<CouponStatus, "neutral" | "success" | "warning"> = {
  draft: "neutral",
  active: "success",
  paused: "warning",
  ended: "neutral",
};

const STATUS_LABEL: Record<CouponStatus, string> = {
  draft: "Draft",
  active: "Active",
  paused: "Paused",
  ended: "Ended",
};

const REDEMPTION_TONE: Record<RedemptionRecord["status"], "success" | "critical" | "neutral"> = {
  issued: "success",
  failed: "critical",
  // A merchant deliberately pulling a code back is not a failure, so it is not red.
  revoked: "neutral",
};

const REDEMPTION_LABEL: Record<RedemptionRecord["status"], string> = {
  issued: "Issued",
  failed: "Failed",
  revoked: "Revoked",
};

const dateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

/**
 * "20% off" or "12 off".
 *
 * No currency symbol on a fixed amount. CouponRecord carries no currency, and the screen that
 * shipped printed "$" regardless — a guess about money, wrong for every store not pricing in
 * dollars. The unit is named in words where the amount is entered instead.
 */
function formatDiscount(coupon: CouponRecord): string {
  return coupon.discountType === "percentage" ? `${coupon.discountValue}% off` : `${coupon.discountValue} off`;
}

/** Shopify's own discounts page takes the numeric id, not the full GID. */
function discountAdminUrl(storeDomain: string, shopifyDiscountId: string): string {
  return `https://${storeDomain}/admin/discounts/${shopifyDiscountId.split("/").pop()}`;
}

export function CouponsScreen() {
  const { coupons, redemptionsByCoupon, storeDomain } = useLoaderData() as CouponsScreenData;

  const createFetcher = useFetcher<CouponsActionData>();
  const endFetcher = useFetcher<CouponsActionData>();

  const [name, setName] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percentage");
  const [discountValue, setDiscountValue] = useState("10");
  const [eligibility, setEligibility] = useState<CouponEligibility>("all");
  const [minimumOrderAmount, setMinimumOrderAmount] = useState("");
  const [usageLimit, setUsageLimit] = useState("");
  const [perCustomerLimit, setPerCustomerLimit] = useState("1");
  const [endTarget, setEndTarget] = useState<CouponRecord | null>(null);

  const endModal = useOverlay(END_MODAL);
  const creating = createFetcher.state !== "idle";
  const ending = endFetcher.state !== "idle";
  const createError = createFetcher.data && !createFetcher.data.ok ? createFetcher.data.error : null;

  useEffect(() => {
    if (!createFetcher.data?.ok) return;
    showToast(createFetcher.data.message || "Campaign created as a draft.");
    setName("");
    setDiscountValue("10");
    setMinimumOrderAmount("");
    setUsageLimit("");
    setPerCustomerLimit("1");
  }, [createFetcher.data]);

  useEffect(() => {
    if (!endFetcher.data) return;

    if (endFetcher.data.ok) {
      showToast(endFetcher.data.message || "Done.");
      endModal.hide();
      setEndTarget(null);
    } else {
      showToast(endFetcher.data.error || "That did not work.", { isError: true });
    }
  }, [endFetcher.data, endModal]);

  const create = () => {
    const formData = new FormData();
    formData.set("intent", "create");
    formData.set("name", name);
    formData.set("discountType", discountType);
    formData.set("discountValue", discountValue);
    formData.set("eligibility", eligibility);
    formData.set("minimumOrderAmount", minimumOrderAmount);
    formData.set("usageLimit", usageLimit);
    formData.set("perCustomerLimit", perCustomerLimit);
    createFetcher.submit(formData, { method: "post" });
  };

  // A campaign that never reached Shopify has nothing to switch off there, so the same prompt
  // deletes it instead of ending it.
  const targetIsDraft = endTarget !== null && !endTarget.shopifyDiscountId;

  const confirmEnd = () => {
    if (!endTarget) return;
    const formData = new FormData();
    formData.set("id", endTarget.id);
    if (targetIsDraft) {
      formData.set("intent", "deleteDraft");
    } else {
      formData.set("intent", "setStatus");
      formData.set("status", "ended");
    }
    endFetcher.submit(formData, { method: "post" });
  };

  const live = coupons.filter((coupon) => coupon.status === "active").length;
  const issued = coupons.reduce((sum, coupon) => sum + coupon.issuedCount, 0);

  return (
    <s-page heading="Coupons" inlineSize="large">
      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          A campaign that has nothing to do with reviews: a real Shopify discount code your team
          hands out directly. Every campaign starts as a draft, and nothing exists in Shopify until
          you activate it.
        </s-paragraph>
      </div>

      {/* Campaigns first. A merchant arriving to check on a live campaign should not have to
          read a seven-field creation form to reach it. */}
      <s-section heading="Your campaigns">
        {coupons.length === 0 ? (
          <div className={styles.emptyState}>
            <h3 className={styles.emptyTitle}>No campaigns yet</h3>
            <p className={styles.emptyBody}>
              Create one below. It stays a draft, with nothing in Shopify, until you activate it.
            </p>
          </div>
        ) : (
          <>
            <div className={styles.figures}>
              <div className={styles.figure} role="group" aria-label={`Campaigns: ${coupons.length}`}>
                <span className={styles.figureValue}>{coupons.length}</span>
                <span className={styles.figureLabel}>Campaigns</span>
              </div>
              <div className={styles.figure} role="group" aria-label={`Live right now: ${live}`}>
                <span className={styles.figureValue}>{live}</span>
                <span className={styles.figureLabel}>Live right now</span>
              </div>
              <div className={styles.figure} role="group" aria-label={`Personal codes issued: ${issued}`}>
                <span className={styles.figureValue}>{issued}</span>
                <span className={styles.figureLabel}>Personal codes issued</span>
              </div>
            </div>

            <ul className={styles.groupList}>
              {coupons.map((coupon) => (
                <CouponCard
                  key={coupon.id}
                  coupon={coupon}
                  storeDomain={storeDomain}
                  redemptions={redemptionsByCoupon[coupon.id] ?? []}
                  onRequestEnd={() => {
                    setEndTarget(coupon);
                    endModal.show();
                  }}
                />
              ))}
            </ul>
          </>
        )}
      </s-section>

      <s-section heading="Start a campaign">
        {createError ? (
          <s-banner tone="critical" heading="That could not be created">
            <s-paragraph>{createError}</s-paragraph>
          </s-banner>
        ) : null}

        <div className={styles.stack}>
          <s-text-field
            label="What is it called?"
            details="Only you see this. The discount code itself is generated on activation."
            placeholder="Summer sale"
            value={name}
            onInput={(event) => setName((event.target as HTMLInputElement).value)}
          />

          <div className={styles.fieldGrid}>
            <s-select
              label="Discount type"
              value={discountType}
              onChange={(event) =>
                setDiscountType((event.target as HTMLSelectElement).value as CouponDiscountType)
              }
            >
              <s-option value="percentage">Percentage off</s-option>
              <s-option value="fixed_amount">Fixed amount off</s-option>
            </s-select>

            <s-number-field
              label={discountType === "percentage" ? "Percentage" : "Amount"}
              // The one place the unit is stated, in words, because nothing here knows the
              // store's currency code.
              details={discountType === "percentage" ? undefined : "In your store's own currency."}
              min={0}
              {...(discountType === "percentage" ? { max: 100 } : {})}
              value={discountValue}
              onInput={(event) => setDiscountValue((event.target as HTMLInputElement).value)}
            />

            <s-select
              label="Who can use it"
              value={eligibility}
              onChange={(event) =>
                setEligibility((event.target as HTMLSelectElement).value as CouponEligibility)
              }
            >
              <s-option value="all">Anyone</s-option>
              <s-option value="new_customers">First-time customers only</s-option>
            </s-select>
          </div>

          {/* A disclosure, not a checkbox that reveals fields. */}
          <details className={styles.disclosure}>
            <summary className={styles.disclosureSummary}>Limits</summary>
            <div className={styles.fieldGrid}>
              <s-number-field
                label="Minimum order"
                details="Leave blank for no minimum."
                min={0}
                value={minimumOrderAmount}
                onInput={(event) => setMinimumOrderAmount((event.target as HTMLInputElement).value)}
              />
              <s-number-field
                label="Total uses"
                details="Leave blank for unlimited."
                min={1}
                value={usageLimit}
                onInput={(event) => setUsageLimit((event.target as HTMLInputElement).value)}
              />
              <s-number-field
                label="Uses per customer"
                min={1}
                value={perCustomerLimit}
                onInput={(event) => setPerCustomerLimit((event.target as HTMLInputElement).value)}
              />
            </div>
          </details>

          <div className={styles.row}>
            <s-button variant="primary" onClick={create} {...(creating || !name.trim() ? { disabled: true } : {})}>
              {creating ? "Creating…" : "Create as a draft"}
            </s-button>
          </div>
        </div>
      </s-section>

      {/* Ending is the one irreversible action on a campaign that reached Shopify: it deactivates
          the real discount and there is no path back to active. Pause is the reversible one, and
          is deliberately left unconfirmed. A draft never reached Shopify, so it is deleted
          instead, and the prompt says so. */}
      <s-modal id={END_MODAL} heading={targetIsDraft ? "Delete this draft?" : "End this campaign?"}>
        {targetIsDraft ? (
          <s-paragraph>
            {endTarget ? `“${endTarget.name}” was never activated, so nothing exists in Shopify. Deleting it removes it from this list.` : ""}
          </s-paragraph>
        ) : (
          <>
            <s-paragraph>
              {endTarget
                ? `“${endTarget.name}” is switched off in Shopify and cannot be reactivated. Any codes already issued from it stop working.`
                : ""}
            </s-paragraph>
            <s-paragraph>To stop it for now and bring it back later, use Pause instead.</s-paragraph>
          </>
        )}
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => endModal.hide()}>
            {targetIsDraft ? "Keep draft" : "Keep campaign"}
          </s-button>
          <s-button variant="primary" tone="critical" {...(ending ? { disabled: true } : {})} onClick={confirmEnd}>
            {targetIsDraft ? (ending ? "Deleting…" : "Delete draft") : ending ? "Ending…" : "End it for good"}
          </s-button>
        </div>
      </s-modal>
    </s-page>
  );
}

/** One campaign. Its own component so each keeps its own in-flight state and own results. */
function CouponCard({
  coupon,
  storeDomain,
  redemptions,
  onRequestEnd,
}: {
  coupon: CouponRecord;
  storeDomain: string;
  redemptions: RedemptionRecord[];
  onRequestEnd: () => void;
}) {
  const statusFetcher = useFetcher<CouponsActionData>();
  const issueFetcher = useFetcher<CouponsActionData>();
  /** Revoking a code and checking its real usage. Its own fetcher so neither clobbers the
   *  issue form's result. */
  const codeFetcher = useFetcher<CouponsActionData>();

  const [email, setEmail] = useState("");

  const statusBusy = statusFetcher.state !== "idle";
  const issuing = issueFetcher.state !== "idle";
  const codeBusy = codeFetcher.state !== "idle";

  useEffect(() => {
    if (!issueFetcher.data?.ok) return;
    setEmail("");
  }, [issueFetcher.data]);

  const setStatus = (status: Exclude<CouponStatus, "draft">) => {
    const formData = new FormData();
    formData.set("intent", "setStatus");
    formData.set("id", coupon.id);
    formData.set("status", status);
    statusFetcher.submit(formData, { method: "post" });
  };

  const issue = () => {
    const formData = new FormData();
    formData.set("intent", "issue");
    formData.set("id", coupon.id);
    formData.set("customerEmail", email);
    issueFetcher.submit(formData, { method: "post" });
  };

  const redemptionTable: TableColumn<RedemptionRecord>[] = [
    {
      key: "customerEmail",
      header: "Customer",
      width: "32%",
      render: (row) => <span className={styles.memberName}>{row.customerEmail}</span>,
    },
    {
      key: "code",
      header: "Code",
      width: "26%",
      // A real code or an em-dash. CouponRedemption.discountCode is only ever set once
      // Shopify's own mutation returned one, so there is never a placeholder to show.
      render: (row) => (row.discountCode ? <span className={styles.codeChip}>{row.discountCode}</span> : "—"),
    },
    {
      key: "status",
      header: "Status",
      width: "14%",
      render: (row) => <s-badge tone={REDEMPTION_TONE[row.status]}>{REDEMPTION_LABEL[row.status]}</s-badge>,
    },
    {
      key: "createdAt",
      header: "Issued",
      width: "14%",
      align: "end",
      numeric: true,
      hideOnNarrow: true,
      render: (row) => dateFormatter.format(new Date(row.createdAt)),
    },
    {
      key: "actions",
      header: "Actions",
      width: "14%",
      headerHidden: true,
      interactive: true,
      render: (row) => (
        <div className={styles.recordActions}>
          {/* Only a code Shopify actually minted can be looked up or withdrawn. */}
          {row.discountCode ? (
            <s-button
              variant="secondary"
              {...(codeBusy ? { disabled: true } : {})}
              onClick={() =>
                codeFetcher.submit({ intent: "checkUsage", discountCode: row.discountCode! }, { method: "post" })
              }
            >
              Check usage
            </s-button>
          ) : null}
          {row.status === "issued" ? (
            <s-button
              variant="secondary"
              {...(codeBusy ? { disabled: true } : {})}
              onClick={() =>
                codeFetcher.submit({ intent: "revokeRedemption", redemptionId: row.id }, { method: "post" })
              }
            >
              Revoke
            </s-button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <li className={styles.groupItem}>
      <div className={styles.groupHead}>
        <div className={styles.recordBody}>
          <span className={styles.couponName}>
            {coupon.name} <s-badge tone={STATUS_TONE[coupon.status]}>{STATUS_LABEL[coupon.status]}</s-badge>
          </span>
          <span className={styles.recordSub}>
            {formatDiscount(coupon)} · {coupon.eligibility === "new_customers" ? "First-time customers" : "Anyone"} ·{" "}
            {coupon.issuedCount} personal code{coupon.issuedCount === 1 ? "" : "s"} issued
            {coupon.usageLimit ? ` · capped at ${coupon.usageLimit} uses` : ""} · {coupon.perCustomerLimit} per
            customer
          </span>
        </div>

        <div className={styles.recordActions}>
          {coupon.status !== "active" && coupon.status !== "ended" ? (
            <s-button variant="primary" onClick={() => setStatus("active")} {...(statusBusy ? { disabled: true } : {})}>
              {statusBusy ? "Working…" : coupon.shopifyDiscountId ? "Resume" : "Activate"}
            </s-button>
          ) : null}
          {coupon.status === "active" ? (
            <s-button
              variant="secondary"
              onClick={() => setStatus("paused")}
              {...(statusBusy ? { disabled: true } : {})}
            >
              Pause
            </s-button>
          ) : null}
          {/* Never activated: nothing in Shopify to end, so it can simply be deleted. */}
          {!coupon.shopifyDiscountId && coupon.issuedCount === 0 ? (
            <s-button
              variant="secondary"
              tone="critical"
              onClick={onRequestEnd}
              {...(statusBusy ? { disabled: true } : {})}
            >
              Delete draft
            </s-button>
          ) : coupon.status !== "ended" ? (
            <s-button
              variant="secondary"
              tone="critical"
              onClick={onRequestEnd}
              {...(statusBusy ? { disabled: true } : {})}
            >
              End
            </s-button>
          ) : null}
        </div>
      </div>

      {statusFetcher.data && !statusFetcher.data.ok ? (
        <s-banner tone="critical">
          <s-paragraph>{statusFetcher.data.error}</s-paragraph>
        </s-banner>
      ) : null}

      {/* A usage count is the answer to a question the merchant just asked, so it is shown
          here rather than in a toast that disappears. When Shopify cannot answer, that is
          reported as a failure — "0 uses" would be a fabricated fact about revenue. */}
      {codeFetcher.data ? (
        <s-banner tone={codeFetcher.data.ok ? "info" : "critical"}>
          <s-paragraph>{codeFetcher.data.ok ? codeFetcher.data.message : codeFetcher.data.error}</s-paragraph>
        </s-banner>
      ) : null}

      {coupon.discountCode && coupon.shopifyDiscountId ? (
        <div className={styles.row}>
          <span className={styles.codeChip}>{coupon.discountCode}</span>
          <s-link href={discountAdminUrl(storeDomain, coupon.shopifyDiscountId)} target="_blank">
            Open it in Shopify
          </s-link>
        </div>
      ) : null}

      {coupon.status === "active" ? (
        <div className={styles.group}>
          <div className={styles.row}>
            <div className={styles.rowField}>
              <s-email-field
                label="Issue a personal code to one customer"
                placeholder="customer@example.com"
                value={email}
                onInput={(event) => setEmail((event.target as HTMLInputElement).value)}
                {...(issueFetcher.data && !issueFetcher.data.ok ? { error: issueFetcher.data.error } : {})}
              />
            </div>
            <s-button variant="secondary" onClick={issue} {...(issuing || !email ? { disabled: true } : {})}>
              {issuing ? "Issuing…" : "Issue code"}
            </s-button>
          </div>
          <span className={styles.saveNote} role="status" aria-live="polite">
            {issueFetcher.data?.ok ? issueFetcher.data.message : ""}
          </span>
        </div>
      ) : null}

      {redemptions.length > 0 ? (
        <details className={styles.disclosure}>
          <summary className={styles.disclosureSummary}>
            {redemptions.length} personal code{redemptions.length === 1 ? "" : "s"}
          </summary>
          <Table
            rows={redemptions}
            columns={redemptionTable}
            getRowKey={(row) => row.id}
            ariaLabel={`Personal codes issued for ${coupon.name}`}
            density="compact"
            maxHeight="18rem"
          />
        </details>
      ) : null}
    </li>
  );
}
