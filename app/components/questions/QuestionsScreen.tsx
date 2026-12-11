// Customer questions, rebuilt on Polaris web components.
//
// The pilot for the whole redesign: the first screen where the page frame, buttons, badges,
// banners, fields and modals are Shopify's own components rather than this app's imitations of
// them, and where toasts go through App Bridge instead of a per-page Polaris <Frame>.
//
// WHAT STAYED APP-OWNED, AND WHY
//
// Polaris web components have no tab set and no data table with per-column priority, so the
// filter tabs and <Table> are still ours. Everything Polaris does provide is Polaris's,
// unstyled by us — see DESIGN.md's two-layer rule. That is also why this screen has no
// stylesheet of its own: it reuses the existing app.questions.module.css for the handful of
// things the platform does not draw (row text clamping, the filter tabs, the empty state).
//
// WHAT DID NOT CHANGE
//
// The loader, the action, and every form field name and `_intent` value. This renders the same
// four requests the legacy screen does, which is what app.questions.actionContract.test.ts
// pins. A merchant on this screen and a merchant on the old one are talking to the same server.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLoaderData, useLocation, useNavigation, useSearchParams } from "react-router";

import { Table, type TableColumn } from "../ui/Table";
import { WorkspaceTabs } from "../ui/WorkspaceTabs";
import { REVIEW_WORKSPACE_TABS } from "../ui/reviewWorkspaceTabs";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import type { QuestionWithProduct } from "../../services/question.server";
import { answerHint, QUESTION_TABS, QuestionStatus, storefrontQuestionsCopy } from "../../services/question.shared";
import { REVIEW_HIDE_REASONS, reviewHideReasonLabel, type ReviewHideReasonId } from "../../services/review.shared";
import styles from "../../styles/app.questions.module.css";
import { appContextSearch } from "../ui/appContextSearch";

/** Ids for the two overlays. Module constants because useOverlay looks them up in the DOM. */
const ANSWER_MODAL = "questions-answer-modal";
const HIDE_MODAL = "questions-hide-modal";

type QuestionsLoaderData = {
  questions: QuestionWithProduct[];
  counts: { all: number; answered: number; unanswered: number };
  tab: string;
  search: string;
  storefrontEnabled: boolean;
};

type QuestionsActionData = { ok: boolean; message?: string; error?: string };

function statusToneFor(question: QuestionWithProduct) {
  if (question.status === QuestionStatus.PUBLISHED) return "success" as const;
  if (question.status === QuestionStatus.REJECTED) return "critical" as const;
  return "warning" as const;
}

function statusLabelFor(question: QuestionWithProduct) {
  if (question.status === QuestionStatus.PUBLISHED) return "Published";
  if (question.status === QuestionStatus.REJECTED) return "Hidden";
  return "Pending";
}

export function QuestionsScreen() {
  const { questions, counts, tab, search, storefrontEnabled } = useLoaderData() as QuestionsLoaderData;
  const storefrontCopy = storefrontQuestionsCopy(storefrontEnabled);
  const location = useLocation();
  const navigation = useNavigation();
  const fetcher = useFetcher<QuestionsActionData>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState(search);
  const [answering, setAnswering] = useState<QuestionWithProduct | null>(null);
  const [answerDraft, setAnswerDraft] = useState("");
  const [hiding, setHiding] = useState<string | null>(null);
  const [hideReason, setHideReason] = useState<ReviewHideReasonId>(REVIEW_HIDE_REASONS[0].id);
  // Shown only when App Bridge is absent and the toast therefore never appeared — the design
  // harness, or a script that has not loaded. Never both.
  const [inlineResult, setInlineResult] = useState<QuestionsActionData | null>(null);

  const answerModal = useOverlay(ANSWER_MODAL);
  const hideModal = useOverlay(HIDE_MODAL);

  const isBusy = fetcher.state !== "idle" || navigation.state === "loading";

  // fetcher.data holds the LAST result for the life of the component, so comparing identity
  // against the previous render is what separates "a request just finished" from "this
  // component re-rendered for some other reason" — without it, closing one modal re-fires the
  // toast for the previous action.
  const lastResult = useRef<QuestionsActionData | null>(null);

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || fetcher.data === lastResult.current) return;
    lastResult.current = fetcher.data;

    const result = fetcher.data;
    const message = result.ok ? (result.message ?? "Done.") : (result.error ?? "Something went wrong.");
    if (!showToast(message, { isError: !result.ok })) setInlineResult(result);

    if (result.ok) {
      answerModal.hide();
      hideModal.hide();
    }
  }, [fetcher.state, fetcher.data, answerModal, hideModal]);

  // Debounced search, so a query runs once the merchant stops typing rather than per keystroke.
  useEffect(() => {
    if (searchInput === search) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (searchInput) next.set("search", searchInput);
      else next.delete("search");
      setSearchParams(next, { replace: true, preventScrollReset: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, search, searchParams, setSearchParams]);

  const submit = (fields: Record<string, string>) => {
    setInlineResult(null);
    fetcher.submit(fields, { method: "post" });
  };

  const countFor = (tabId: string) =>
    tabId === "answered" ? counts.answered : tabId === "unanswered" ? counts.unanswered : counts.all;

  const openAnswer = (question: QuestionWithProduct) => {
    setAnswering(question);
    setAnswerDraft(question.answer ?? "");
    answerModal.show();
  };

  const openHide = (questionId: string) => {
    setHiding(questionId);
    setHideReason(REVIEW_HIDE_REASONS[0].id);
    hideModal.show();
  };

  const columns: TableColumn<QuestionWithProduct>[] = useMemo(
    () => [
      {
        key: "asker",
        header: "Customer",
        width: "14%",
        hideOnNarrow: true,
        render: (question) => <span className={styles.asker}>{question.askerName}</span>,
      },
      {
        key: "question",
        header: "Question",
        render: (question) => (
          <div>
            <p className={styles.questionBody}>{question.body}</p>
            {question.answer ? <p className={styles.answerPreview}>{question.answer}</p> : null}
            {/* What the narrower table drops, carried here so the question keeps room and nothing
                becomes unreachable: the product once the table is cramped (it goes first, as on
                Reviews), then status and asker too once it is narrow. Hidden at full width,
                where the columns show all three. */}
            <div className={styles.narrowMeta}>
              <span className={styles.metaNarrowOnly}>
                <s-badge tone={statusToneFor(question)}>{statusLabelFor(question)}</s-badge>
              </span>
              <span>
                <span className={styles.metaNarrowOnly}>{question.askerName} · </span>
                {question.product?.name ?? question.productTitle ?? "Store"}
              </span>
            </div>
          </div>
        ),
      },
      {
        key: "product",
        header: "Product",
        width: "16%",
        hideOnNarrow: true,
        // At ~700px it left the question 117px — two words and an ellipsis.
        hideOnCramped: true,
        render: (question) => (
          <span className={styles.product}>{question.product?.name ?? question.productTitle ?? "Store"}</span>
        ),
      },
      {
        key: "status",
        header: "Status",
        width: "7rem",
        hideOnNarrow: true,
        render: (question) => (
          <div className={styles.statusCell}>
            <s-badge tone={statusToneFor(question)}>{statusLabelFor(question)}</s-badge>
            {question.hiddenReason ? (
              <span className={styles.hiddenReason}>
                {reviewHideReasonLabel(question.hiddenReason) ?? question.hiddenReason}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        key: "actions",
        header: "Actions",
        width: "12rem",
        // Stacked below 640px (see .rowActions), so the question keeps most of a phone's width.
        // At 12rem with the status column beside it, the question column measured 0px at 390.
        widthNarrow: "7.5rem",
        headerHidden: true,
        interactive: true,
        render: (question) => (
          <div className={styles.rowActions}>
            <s-button
              variant="secondary"
              {...(isBusy ? { disabled: true } : {})}
              onClick={() => openAnswer(question)}
            >
              {question.answer ? "Edit answer" : "Answer"}
            </s-button>
            {question.status === QuestionStatus.REJECTED ? (
              <s-button
                variant="tertiary"
                {...(isBusy ? { disabled: true } : {})}
                onClick={() => submit({ _intent: "publish", questionId: question.id })}
              >
                Restore
              </s-button>
            ) : (
              <s-button
                variant="tertiary"
                {...(isBusy ? { disabled: true } : {})}
                onClick={() => openHide(question.id)}
              >
                Hide
              </s-button>
            )}
          </div>
        ),
      },
    ],
    // The cells close over isBusy and the two openers, which are stable per render of this
    // component; nothing else in them changes.
    [isBusy], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <>
      {/* Polaris's slots are passed as `slot`-attributed children in React, not as props: the
          React JSX types deliberately omit the prop forms that the Preact ones carry. */}
      <s-page heading="Customer questions">
        <s-paragraph color="subdued">
          Answer what shoppers ask, and publish the answers to your product pages.
        </s-paragraph>
        {inlineResult ? (
          <s-banner tone={inlineResult.ok ? "success" : "critical"}>
            {inlineResult.ok ? (inlineResult.message ?? "Done.") : (inlineResult.error ?? "Something went wrong.")}
          </s-banner>
        ) : null}

        {/* Workspace navigation sits on the page, above the card: it belongs to the workspace,
            not to the table inside it. */}
        <WorkspaceTabs
          tabs={REVIEW_WORKSPACE_TABS}
          currentPath={location.pathname}
          search={appContextSearch(location.search)}
          ariaLabel="Reviews workspace"
        />

        <s-section heading="Questions on your storefront">
          <div className={styles.storefront}>
            <div className={styles.storefrontText}>
              <p className={styles.storefrontTitle}>
                <s-badge {...(storefrontEnabled ? { tone: "success" as const } : {})}>{storefrontCopy.status}</s-badge>{" "}
                {storefrontCopy.summary}
              </p>
              <p className={styles.storefrontBody}>{storefrontCopy.detail}</p>
            </div>
            <s-button
              variant={storefrontEnabled ? "secondary" : "primary"}
              {...(isBusy ? { disabled: true } : {})}
              onClick={() => submit({ _intent: "storefront-questions", enabled: String(!storefrontEnabled) })}
            >
              {storefrontCopy.buttonLabel}
            </s-button>
          </div>
        </s-section>

        <s-section>
          <div className={styles.toolbar}>
            <div className={styles.tabs} role="group" aria-label="Filter questions">
              {QUESTION_TABS.map((option) => (
                <button
                  key={option.id || "all"}
                  type="button"
                  className={`${styles.tab} ${tab === option.id ? styles.tabActive : ""}`}
                  aria-pressed={tab === option.id}
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    if (option.id) next.set("tab", option.id);
                    else next.delete("tab");
                    setSearchParams(next, { preventScrollReset: true });
                  }}
                >
                  {option.label}
                  <span className={styles.tabCount}>{countFor(option.id)}</span>
                </button>
              ))}
            </div>

            <div className={styles.searchField}>
              <s-search-field
                label="Search questions"
                labelAccessibilityVisibility="exclusive"
                name="search"
                placeholder="Search questions, answers, or customers"
                value={searchInput}
                onInput={(event) => setSearchInput((event.target as HTMLInputElement).value)}
              />
            </div>
          </div>

          <Table
            columns={columns}
            rows={questions}
            getRowKey={(question) => question.id}
            ariaLabel="Customer questions"
            empty={
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>No questions yet</p>
                <p className={styles.emptyBody}>
                  Questions customers ask on your product pages appear here, ready for you to answer.
                </p>
              </div>
            }
          />
        </s-section>
      </s-page>

      {/* Both overlays stay mounted and are opened imperatively — see ui/useOverlay.ts. Their
          contents follow the row the merchant chose, which is why they cannot be declarative
          `commandFor` triggers. */}
      {/* Actions last, in an app-owned row. s-modal in the polaris-2.js build this app loads
          renders only a default slot — the primaryAction/secondaryActions slots its types
          describe are not there, so a slotted button lands in the body wherever it appears in
          source order. Placing the row last makes the footer deterministic rather than
          accidental. See docs/REDESIGN_ROLLOUT.md. */}
      <s-modal id={ANSWER_MODAL} heading="Answer question" onHide={() => setAnswering(null)}>
        {answering ? <p className={styles.modalQuestion}>{answering.body}</p> : null}
        <s-text-area
          label="Your answer"
          name="answer"
          rows={5}
          value={answerDraft}
          placeholder="Answer the question as you would to a customer."
          details={answering ? answerHint(answering) : undefined}
          onInput={(event) => setAnswerDraft((event.target as HTMLTextAreaElement).value)}
        />

        <div className={styles.modalActions}>
          <s-button onClick={() => answerModal.hide()}>Cancel</s-button>
          <s-button
            variant="primary"
            {...(isBusy ? { loading: true } : {})}
            onClick={() => {
              if (answering) submit({ _intent: "answer", questionId: answering.id, answer: answerDraft });
            }}
          >
            Save and publish
          </s-button>
        </div>
      </s-modal>

      <s-modal id={HIDE_MODAL} heading="Hide question" onHide={() => setHiding(null)}>
        <s-select
          label="Reason for hiding"
          name="hideReason"
          value={hideReason}
          details="Recorded with the question for your own records. It is never shown to customers."
          onChange={(event) => setHideReason((event.target as HTMLSelectElement).value as ReviewHideReasonId)}
        >
          {REVIEW_HIDE_REASONS.map((reason) => (
            <s-option key={reason.id} value={reason.id}>
              {reason.label}
            </s-option>
          ))}
        </s-select>

        <div className={styles.modalActions}>
          <s-button onClick={() => hideModal.hide()}>Cancel</s-button>
          <s-button
            variant="primary"
            tone="critical"
            onClick={() => {
              if (hiding) submit({ _intent: "hide", questionId: hiding, hideReason });
            }}
          >
            Hide question
          </s-button>
        </div>
      </s-modal>
    </>
  );
}
