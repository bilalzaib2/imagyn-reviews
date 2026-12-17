// Importing reviews from another platform, rebuilt on Polaris web components.
//
// WHAT CHANGED, AND WHY
//
// The screen that shipped is functionally complete — five real importers, a genuine dry run, a
// real undo — and reads like a form someone filled in from the inside out. Three things made it
// hard to finish an import on:
//
//  1. All twenty mappable columns in one flat table of selects, with the two that can fail an
//     import ("Rating", "Review content") buried among eighteen optional ones. Now grouped:
//     the required pair is open, the rest collapse. See importFields.shared.ts — the same
//     twenty keys, and a test pins them against the importer's own row type.
//  2. The three steps were a list of text, not a state. A merchant who had uploaded a file and
//     got a mapping error could not tell whether they were being asked to re-upload. Now each
//     step says what it is waiting for, and the list carries aria-current.
//  3. Undo went through window.confirm — a browser dialog, in an iframe, for a destructive
//     action that names a number. It is an s-modal that states the count.
//
// WHAT DID NOT CHANGE
//
// The four intents (detect, preview, import, undo) and every field name they carry, including
// the JSON-encoded `overrides` payload and `publicationMode`. The dry run still runs through
// the same importReviews call with the same arguments, so a preview still predicts the import
// it precedes. app.settings.import.actionContract.test.ts pins all of it.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";

import { BackLink } from "../ui/BackLink";
import { showToast } from "../ui/toast";
import { useOverlay } from "../ui/useOverlay";
import {
  IMPORT_FIELD_GROUPS,
  IMPORT_REQUIRED_FIELDS,
  importFieldLabel,
} from "./importFields.shared";
import {
  PUBLICATION_MODES,
  type ColumnDetectionResult,
  type HeaderOverrides,
  type ImportSource,
  type PublicationMode,
} from "../../services/importers/types";
import type { ImportResult } from "../../services/reviewImportExport.server";
import styles from "../../styles/app.import.next.module.css";
import { ImportVerificationSection } from "./ImportVerificationSection";

const UNDO_MODAL = "import-undo-modal";

type ImportBatch = {
  id: string;
  source: string;
  filename: string | null;
  imported: number;
  duplicates: number;
  status: string;
  createdAt: string | Date;
  errorDetail: unknown;
};

/** Exactly what app/routes/app.settings.import.tsx's loader returns. */
export interface ImportScreenData {
  sources: Array<{ value: ImportSource; label: string; available: boolean }>;
  batches: ImportBatch[];
  unverifiedImported: number;
}

type ImportActionData =
  | { ok: true; intent: "detect"; detection: ColumnDetectionResult }
  | { ok: true; intent: "preview" | "import"; result: ImportResult }
  | { ok: true; intent: "undo"; message: string }
  | { ok: false; intent: string; error: string };

const STATUS_LABEL: Record<string, string> = {
  completed: "Completed",
  failed: "Failed",
  undone: "Undone",
  running: "Running",
};

function statusToneFor(status: string) {
  if (status === "completed") return "success" as const;
  if (status === "failed") return "critical" as const;
  if (status === "running") return "info" as const;
  return "neutral" as const;
}

/**
 * Turns a batch's stored errorDetail into something a merchant can act on.
 *
 * Carried over from the legacy screen unchanged, including the reason it exists: a failed
 * import showed the word "failed" and nothing else, while the reason sat in the database
 * unread — so the one person who could fix the file was the only one not told what was wrong.
 */
function summariseImportErrors(errorDetail: unknown): string[] {
  if (!errorDetail || typeof errorDetail !== "object") return [];
  const detail = errorDetail as Record<string, unknown>;
  const messages: string[] = [];

  const push = (value: unknown) => {
    if (typeof value === "string" && value.trim()) messages.push(value.trim());
  };
  const pushAll = (value: unknown) => {
    if (Array.isArray(value)) value.slice(0, 3).forEach(push);
  };

  pushAll(detail.fileErrors);
  pushAll(detail.errors);
  push(detail.message);

  const missing = Array.isArray(detail.missingProducts) ? detail.missingProducts.length : 0;
  if (missing > 0) {
    messages.push(`${missing} row${missing === 1 ? "" : "s"} referenced a product that could not be matched.`);
  }

  const ambiguous = Array.isArray(detail.ambiguousProducts) ? detail.ambiguousProducts.length : 0;
  if (ambiguous > 0) {
    messages.push(`${ambiguous} row${ambiguous === 1 ? "" : "s"} matched more than one product.`);
  }

  return messages;
}

const formatCount = (value: number) => new Intl.NumberFormat("en").format(value);

const formatDateTime = (value: string | Date) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

/** Bytes as a merchant reads them. The drop zone claims a 25MB ceiling, so MB is the unit. */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ImportScreen() {
  const { sources, batches, unverifiedImported } = useLoaderData() as ImportScreenData;

  const detectFetcher = useFetcher<ImportActionData>();
  const previewFetcher = useFetcher<ImportActionData>();
  const importFetcher = useFetcher<ImportActionData>();
  const undoFetcher = useFetcher<ImportActionData>();

  const [source, setSource] = useState<ImportSource>("csv");
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [overrides, setOverrides] = useState<HeaderOverrides>({});
  const [publicationMode, setPublicationMode] = useState<PublicationMode>("preserve");
  const [undoTarget, setUndoTarget] = useState<ImportBatch | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const undoModal = useOverlay(UNDO_MODAL);

  const detecting = detectFetcher.state !== "idle";
  const previewing = previewFetcher.state !== "idle";
  const importing = importFetcher.state !== "idle";
  const undoing = undoFetcher.state !== "idle";

  const detection =
    detectFetcher.data?.ok && detectFetcher.data.intent === "detect" ? detectFetcher.data.detection : null;
  const detectError = detectFetcher.data && !detectFetcher.data.ok ? detectFetcher.data.error : null;
  const previewResult =
    previewFetcher.data?.ok && previewFetcher.data.intent === "preview" ? previewFetcher.data.result : null;
  const previewError = previewFetcher.data && !previewFetcher.data.ok ? previewFetcher.data.error : null;
  const importResult =
    importFetcher.data?.ok && importFetcher.data.intent === "import" ? importFetcher.data.result : null;
  const importError = importFetcher.data && !importFetcher.data.ok ? importFetcher.data.error : null;

  // The mapping in force: the merchant's override where they set one, the detection otherwise.
  // Derived rather than stored, so changing the source or the file cannot leave a stale value
  // selected against a different file's headers.
  const mappingFor = (field: string) =>
    overrides[field as keyof HeaderOverrides] ??
    detection?.detected[field as keyof ColumnDetectionResult["detected"]] ??
    "";

  // Recomputed against the live overrides, not read off the detection. The detection's own
  // missingRequired was computed before the merchant mapped anything, so a screen that gated
  // Preview on it left the button disabled after they had fixed the problem.
  const stillMissing = useMemo(
    () => IMPORT_REQUIRED_FIELDS.filter((field) => !mappingFor(field)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detection, overrides],
  );

  useEffect(() => {
    if (!undoFetcher.data) return;

    if (undoFetcher.data.ok && undoFetcher.data.intent === "undo") {
      showToast(undoFetcher.data.message);
      undoModal.hide();
      setUndoTarget(null);
    } else if (!undoFetcher.data.ok) {
      showToast(undoFetcher.data.error, { isError: true });
    }
  }, [undoFetcher.data, undoModal]);

  const resetFile = () => {
    setFile(null);
    setFileContent(null);
    setOverrides({});
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const readFile = (chosen: File) => {
    resetFile();
    setFile({ name: chosen.name, size: chosen.size });

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setFileContent(text);

      const formData = new FormData();
      formData.append("_intent", "detect");
      formData.append("source", source);
      formData.append("fileContent", text);
      detectFetcher.submit(formData, { method: "post" });
    };
    reader.onerror = () => showToast("Unable to read that file.", { isError: true });
    reader.readAsText(chosen);
  };

  /**
   * The fields a preview and an import both carry — identical by construction, which is the
   * point: a dry run that is posted differently from the import it precedes is not a dry run.
   *
   * The `_intent` is appended at each call site as a literal rather than passed in as a
   * parameter, so redesignDispatch.test.ts can read both intents out of this file and compare
   * them against the screen that shipped. An intent held in a variable is invisible to it.
   */
  const runFields = () => {
    const formData = new FormData();
    formData.append("source", source);
    formData.append("fileContent", fileContent ?? "");
    formData.append("filename", file?.name || "");
    formData.append("overrides", JSON.stringify(overrides));
    formData.append("publicationMode", publicationMode);
    return formData;
  };

  const runPreview = () => {
    if (!fileContent) return;
    const formData = runFields();
    formData.append("_intent", "preview");
    previewFetcher.submit(formData, { method: "post" });
  };

  const runImport = () => {
    if (!fileContent) return;
    const formData = runFields();
    formData.append("_intent", "import");
    importFetcher.submit(formData, { method: "post" });
  };

  const confirmUndo = () => {
    if (!undoTarget) return;
    const formData = new FormData();
    formData.append("_intent", "undo");
    formData.append("importBatchId", undoTarget.id);
    undoFetcher.submit(formData, { method: "post" });
  };

  const canPreview = Boolean(fileContent) && !detecting && stillMissing.length === 0;

  // Which step the merchant is on. One value, so the step list, the headings and what is shown
  // below cannot disagree — the legacy screen computed each of those separately.
  const step: 1 | 2 | 3 = importResult ? 3 : fileContent ? 2 : 1;

  return (
    <s-page heading="Import reviews" inlineSize="large">
      <div className={styles.pageTop}>
        <BackLink to="/app/settings" label="Settings" />
      </div>

      <div className={styles.pageIntro}>
        <s-paragraph color="subdued">
          Bring your existing reviews across from Judge.me, Loox, Stamped or Ali Reviews, or from a
          CSV of your own. Every import runs as a preview first, and every completed import can be
          undone.
        </s-paragraph>
      </div>

      <s-section>
        <ol className={styles.steps} aria-label="Import steps">
          {(
            [
              { number: 1, label: "Choose a source and upload" },
              { number: 2, label: "Check the mapping, then preview" },
              { number: 3, label: "Import" },
            ] as const
          ).map((entry) => (
            <li
              key={entry.number}
              className={`${styles.step} ${
                entry.number === step ? styles.stepCurrent : entry.number < step ? styles.stepDone : ""
              }`}
              {...(entry.number === step ? { "aria-current": "step" as const } : {})}
            >
              <span className={styles.stepNumber} aria-hidden="true">
                {entry.number}
              </span>
              <span className={styles.stepLabel}>{entry.label}</span>
            </li>
          ))}
        </ol>
      </s-section>

      {/* ------------------------------------------------------------- Step 1 */}
      <s-section heading="Where are your reviews now?">
        {/* Real radio inputs in labels, not buttons carrying role="radio". A native radio group
            gets arrow-key navigation, a single tab stop and the right announcement for free;
            the legacy cards had none of that because role="radio" on a <button> only renames
            it. */}
        <div className={styles.sourceGrid} role="radiogroup" aria-label="Import source">
          {sources.map((entry) => (
            <label
              key={entry.value}
              className={`${styles.sourceCard} ${source === entry.value ? styles.sourceCardActive : ""} ${
                entry.available ? "" : styles.sourceCardUnavailable
              }`}
            >
              <input
                type="radio"
                name="import-source"
                className={styles.sourceRadio}
                value={entry.value}
                checked={source === entry.value}
                disabled={!entry.available}
                onChange={() => {
                  setSource(entry.value);
                  resetFile();
                }}
              />
              <span className={styles.sourceLabel}>{entry.label}</span>
              {/* "Coming soon" is a claim about a roadmap. Ryviu is unavailable because its
                  public column spec is incomplete — see IMPORT_SOURCES' own comment — so the
                  card says that instead. */}
              {entry.available ? null : <span className={styles.sourceNote}>Not supported yet</span>}
            </label>
          ))}
        </div>

        <label
          className={`${styles.dropZone} ${dragging ? styles.dropZoneDragging : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) readFile(dropped);
          }}
        >
          <span className={styles.dropZoneTitle}>
            {file ? file.name : "Drop your CSV export here, or choose a file"}
          </span>
          <span className={styles.dropZoneHint}>
            {file ? `${formatFileSize(file.size)} · choose another to replace it` : ".csv only, up to 25MB"}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className={styles.fileInput}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen) readFile(chosen);
            }}
          />
        </label>

        {detecting ? (
          <p className={styles.working} role="status" aria-live="polite">
            Reading the file…
          </p>
        ) : null}

        {detectError ? (
          <s-banner tone="critical" heading="That file could not be read">
            <s-paragraph>{detectError}</s-paragraph>
          </s-banner>
        ) : null}
      </s-section>

      {/* ------------------------------------------------------------- Step 2 */}
      {detection ? (
        <>
          <s-section heading="Which column is which?">
            <s-paragraph color="subdued">
              {detection.headers.length} column{detection.headers.length === 1 ? "" : "s"} found. Correct
              anything that landed in the wrong place.
            </s-paragraph>

            {stillMissing.length > 0 ? (
              <s-banner tone="critical" heading="Two columns are needed before this can run">
                <s-paragraph>
                  No column is mapped to{" "}
                  {stillMissing.map((field) => importFieldLabel(field)).join(" or ")}. Pick{" "}
                  {stillMissing.length === 1 ? "one" : "them"} below, or export the file again with{" "}
                  {stillMissing.length === 1 ? "that column" : "those columns"} included.
                </s-paragraph>
              </s-banner>
            ) : null}

            {IMPORT_FIELD_GROUPS.map((group) => {
              const mapped = group.fields.filter((field) => mappingFor(field.key)).length;

              const rows = (
                <div className={styles.mappingRows}>
                  {group.fields.map((field) => (
                    <div key={field.key} className={styles.mappingRow}>
                      <label className={styles.mappingLabel} htmlFor={`map-${field.key}`}>
                        {field.label}
                        {field.hint ? <span className={styles.mappingHint}>{field.hint}</span> : null}
                      </label>
                      <select
                        id={`map-${field.key}`}
                        className={styles.mappingSelect}
                        value={mappingFor(field.key)}
                        onChange={(event) =>
                          setOverrides((current) => ({ ...current, [field.key]: event.target.value }))
                        }
                      >
                        <option value="">Not mapped</option>
                        {detection.headers.map((header) => (
                          <option key={header} value={header}>
                            {header}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              );

              // The two required fields are never behind a disclosure. Everything else is —
              // but <details> keeps all twenty in the DOM and reachable, which an "advanced"
              // screen behind a second page would not.
              return group.alwaysOpen ? (
                <div key={group.key} className={styles.mappingGroup}>
                  <h3 className={styles.mappingGroupTitle}>{group.label}</h3>
                  <p className={styles.mappingGroupDescription}>{group.description}</p>
                  {rows}
                </div>
              ) : (
                <details key={group.key} className={styles.mappingGroup}>
                  <summary className={styles.mappingSummary}>
                    <span className={styles.mappingGroupTitle}>{group.label}</span>
                    <span className={styles.mappingCount}>
                      {mapped} of {group.fields.length} mapped
                    </span>
                  </summary>
                  <p className={styles.mappingGroupDescription}>{group.description}</p>
                  {rows}
                </details>
              );
            })}
          </s-section>

          <s-section heading="Should the imported reviews be published?">
            <div className={styles.modeList} role="radiogroup" aria-label="Publication status for imported reviews">
              {PUBLICATION_MODES.map((mode) => (
                <label
                  key={mode.value}
                  className={`${styles.modeCard} ${publicationMode === mode.value ? styles.modeCardActive : ""}`}
                >
                  <input
                    type="radio"
                    name="publication-mode"
                    className={styles.modeRadio}
                    value={mode.value}
                    checked={publicationMode === mode.value}
                    onChange={() => setPublicationMode(mode.value)}
                  />
                  {/* The two lines are direct children of the label rather than wrapped in a
                      body element: a nested wrapper puts the label's text out of reach of
                      jsx-a11y's label-has-associated-control check, and the layout is a grid
                      either way. */}
                  <span className={styles.modeLabel}>{mode.label}</span>
                  <span className={styles.modeDescription}>{mode.description}</span>
                </label>
              ))}
            </div>

            <div className={styles.runActions}>
              <s-button
                variant="primary"
                onClick={runPreview}
                {...(!canPreview || previewing ? { disabled: true } : {})}
              >
                {previewing ? "Checking…" : "Preview import"}
              </s-button>
              <span className={styles.runNote}>Nothing is written until you confirm the preview.</span>
            </div>

            {previewError ? (
              <s-banner tone="critical" heading="The preview did not run">
                <s-paragraph>{previewError}</s-paragraph>
              </s-banner>
            ) : null}
          </s-section>
        </>
      ) : null}

      {/* ------------------------------------------------------------- Step 3 */}
      {previewResult && !importResult ? (
        <s-section heading="What this import would do">
          <s-paragraph color="subdued">Nothing has been written yet.</s-paragraph>
          <ImportBreakdown result={previewResult} />

          {previewResult.expectedImportedCount > 0 ? (
            <div className={styles.runActions}>
              <s-button
                variant="primary"
                onClick={runImport}
                {...(importing ? { disabled: true } : {})}
              >
                {importing
                  ? "Importing…"
                  : `Import ${formatCount(previewResult.expectedImportedCount)} review${
                      previewResult.expectedImportedCount === 1 ? "" : "s"
                    }`}
              </s-button>
              <span className={styles.runNote}>You can undo this afterwards.</span>
            </div>
          ) : (
            // Not a disabled button with no explanation: a preview that would import nothing is
            // a result, and the reason is in the breakdown above it.
            <s-banner tone="warning" heading="Nothing in this file would be imported">
              <s-paragraph>
                Every row was a duplicate, unmatched or invalid. The breakdown above says which.
              </s-paragraph>
            </s-banner>
          )}

          {importError ? (
            <s-banner tone="critical" heading="The import did not run">
              <s-paragraph>{importError}</s-paragraph>
            </s-banner>
          ) : null}
        </s-section>
      ) : null}

      {importResult ? (
        <s-section heading="Import complete">
          <s-banner tone="success" heading={`${formatCount(importResult.expectedImportedCount)} reviews imported`}>
            <s-paragraph>
              {importResult.heldForModeration > 0
                ? `${formatCount(importResult.heldForModeration)} of them are held for your moderation.`
                : "They are live on your storefront now."}
            </s-paragraph>
          </s-banner>
          <ImportBreakdown result={importResult} />
          <div className={styles.runActions}>
            <s-button variant="secondary" href="/app/reviews">
              See the imported reviews
            </s-button>
          </div>
        </s-section>
      ) : null}

      {/* Imported reviews start unverified; this checks them against the store's orders, and
          starts by itself once an import completes. */}
      <ImportVerificationSection
        unverifiedImported={unverifiedImported}
        autoStartKey={importResult && importResult.expectedImportedCount > 0 ? String(importResult.importBatchId ?? importResult.expectedImportedCount) : null}
      />

      {/* ------------------------------------------------------------- History */}
      <s-section heading="Past imports">
        {batches.length === 0 ? (
          <p className={styles.emptyBody}>Nothing imported yet. Your first import will be listed here.</p>
        ) : (
          <ul className={styles.historyList}>
            {batches.map((batch) => {
              const sourceLabel = sources.find((entry) => entry.value === batch.source)?.label ?? batch.source;
              const problems = summariseImportErrors(batch.errorDetail);

              return (
                <li key={batch.id} className={styles.historyItem}>
                  <div className={styles.historyHead}>
                    <div className={styles.historyMeta}>
                      <span className={styles.historyTitle}>
                        {sourceLabel}
                        {batch.filename ? ` · ${batch.filename}` : ""}
                      </span>
                      <span className={styles.historySub}>
                        {formatDateTime(batch.createdAt)} · {formatCount(batch.imported)} imported
                        {batch.duplicates > 0 ? ` · ${formatCount(batch.duplicates)} already here` : ""}
                      </span>
                    </div>
                    <div className={styles.historyActions}>
                      <s-badge tone={statusToneFor(batch.status)}>
                        {STATUS_LABEL[batch.status] ?? batch.status}
                      </s-badge>
                      {batch.status === "completed" && batch.imported > 0 ? (
                        <s-button
                          variant="secondary"
                          {...(undoing ? { disabled: true } : {})}
                          onClick={() => {
                            setUndoTarget(batch);
                            undoModal.show();
                          }}
                        >
                          Undo
                        </s-button>
                      ) : null}
                    </div>
                  </div>

                  {problems.length > 0 ? (
                    <ul className={styles.historyProblems}>
                      {problems.map((problem, index) => (
                        <li key={index}>{problem}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </s-section>

      {/* An s-modal, not window.confirm: a browser dialog inside an embedded iframe, for a
          destructive action, is both unstyleable and easy to miss. This names the count. */}
      <s-modal id={UNDO_MODAL} heading="Undo this import?">
        <s-paragraph>
          {undoTarget
            ? `This removes the ${formatCount(undoTarget.imported)} review${
                undoTarget.imported === 1 ? "" : "s"
              } this import created. It cannot be undone.`
            : ""}
        </s-paragraph>
        <div className={styles.modalActions}>
          <s-button variant="secondary" onClick={() => undoModal.hide()}>
            Keep them
          </s-button>
          <s-button variant="primary" tone="critical" {...(undoing ? { disabled: true } : {})} onClick={confirmUndo}>
            {undoing ? "Removing…" : "Remove the reviews"}
          </s-button>
        </div>
      </s-modal>
    </s-page>
  );
}

/**
 * The counted outcome of a run.
 *
 * Every figure is read off the ImportResult the server computed; none is derived here. Rows
 * that are zero still appear, because "0 invalid" is information a merchant checking a
 * migration wants — but only the ones that are not zero get a tone.
 */
function ImportBreakdown({ result }: { result: ImportResult }) {
  const figures: Array<{ label: string; value: number; tone?: "warning" | "critical" }> = [
    { label: "Rows in the file", value: result.totalRows },
    { label: result.dryRun ? "Would be imported" : "Imported", value: result.expectedImportedCount },
    { label: "Held for moderation", value: result.heldForModeration },
    { label: "Already here", value: result.duplicateRows },
    {
      label: "No matching product",
      value: result.unmatchedRows,
      tone: result.unmatchedRows > 0 ? "warning" : undefined,
    },
    {
      label: "Matched more than one product",
      value: result.ambiguousRows,
      tone: result.ambiguousRows > 0 ? "warning" : undefined,
    },
    { label: "Invalid", value: result.invalidRows, tone: result.invalidRows > 0 ? "critical" : undefined },
    { label: "Photos", value: result.importedMedia },
  ];

  const issueLists: Array<{ title: string; issues: Array<{ row: number; reason: string }> }> = [
    { title: "Rows with no matching product", issues: result.missingProducts },
    { title: "Rows that matched more than one product", issues: result.ambiguousProducts },
    { title: "Rows that could not be read", issues: result.errors },
    { title: "Worth a second look", issues: result.warnings },
    { title: "Photos that were skipped", issues: result.skippedMedia },
  ];

  return (
    <>
      <div className={styles.figures}>
        {figures.map((figure) => (
          <div
            key={figure.label}
            className={`${styles.figure} ${
              figure.tone === "warning" ? styles.figureWarning : figure.tone === "critical" ? styles.figureCritical : ""
            }`}
            role="group"
            aria-label={`${figure.label}: ${formatCount(figure.value)}`}
          >
            <span className={styles.figureValue}>{formatCount(figure.value)}</span>
            <span className={styles.figureLabel}>{figure.label}</span>
          </div>
        ))}
      </div>

      {issueLists
        .filter((list) => list.issues.length > 0)
        .map((list) => (
          <details key={list.title} className={styles.issueGroup}>
            <summary className={styles.issueSummary}>
              <span>{list.title}</span>
              <span className={styles.issueCount}>{formatCount(list.issues.length)}</span>
            </summary>
            <ul className={styles.issueList}>
              {list.issues.map((issue, index) => (
                <li key={index}>
                  {issue.row > 0 ? <span className={styles.issueRow}>Row {issue.row}</span> : null} {issue.reason}
                </li>
              ))}
            </ul>
          </details>
        ))}
    </>
  );
}
