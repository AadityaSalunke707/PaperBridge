"use client";

import { useMemo, useRef, useState } from "react";

import {
  ArrowLeft,
  CircleExclamationPoint,
  FileText,
  Info,
  TriangleExclamationPoint,
} from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isImageDocument } from "@/lib/document-selection";
import {
  DiagnosisCard,
  DiagnosisEditor,
  MedicationCard,
  MedicationEditor,
  diagnosisFields,
  medicationFields,
} from "@/components/extraction/review-items";
import {
  toExtractionResultsView,
  UNSUPPORTED_RESULT_MESSAGE,
  type DocumentSummary,
  type ExtractionWarning,
} from "@/lib/extraction-results";
import type { ExtractionResponse } from "@/lib/extraction-adapter";
import {
  newDiagnosis,
  newMedication,
  saveFields,
  toggleIncluded,
  toReviewDraft,
  type DiagnosisDraft,
  type MedicationDraft,
  type ReviewDraft,
} from "@/lib/review-draft";
import type { SelectedDocument } from "@/types/documents";

/**
 * Mobile-first extraction-results screen. Displays REAL extracted
 * diagnoses + medications + document/field warnings; source-linked;
 * preserves original wording/source/dates where available; honest
 * empty/partial/unreadable/unsupported states; no approval, no
 * copy/export, no clinical reconciliation, no invented data, no
 * re-extraction. Replaces the "Extraction complete" placeholder.
 */
export function ExtractionResults({
  response,
  documents,
  onBackToDocuments,
  onRetry,
  onDraftChange,
}: {
  response: ExtractionResponse;
  documents: SelectedDocument[];
  onBackToDocuments: () => void;
  onRetry?: () => void;
  /** Later approval integration: invalidate approval for output-affecting draft changes. */
  onDraftChange?: (draft: ReviewDraft) => void;
}) {
  const [previewDoc, setPreviewDoc] = useState<DocumentSummary | null>(null);
  const [editing, setEditing] = useState<
    | { kind: "diagnosis"; item: DiagnosisDraft }
    | { kind: "medication"; item: MedicationDraft }
    | null
  >(null);
  const manualId = useRef(0);

  const view = useMemo(
    () => safeView(response, documents),
    [response, documents],
  );
  // Reset the editable draft only when a different extraction response arrives.
  // No effect or rerender can mutate the original payload or retrigger extraction.
  const [reviewState, setReviewState] = useState(() => ({
    response,
    draft: view ? toReviewDraft(view) : null,
  }));
  const draft = reviewState.response === response
    ? reviewState.draft
    : view ? toReviewDraft(view) : null;

  const commit = (next: ReviewDraft) => {
    setReviewState({ response, draft: next });
    onDraftChange?.(next);
  };
  const saveDiagnosis = (edited: DiagnosisDraft) => {
    if (!draft) return;
    const existing = draft.diagnoses.find((item) => item.id === edited.id);
    const previous = existing ?? newDiagnosis(edited.id);
    const saved = saveFields(previous, edited, diagnosisFields);
    if (existing && diagnosisFields.every((field) => existing[field] === saved[field])) {
      setEditing(null);
      return;
    }
    commit({
      ...draft,
      diagnoses: existing
        ? draft.diagnoses.map((item) => item.id === edited.id ? saved : item)
        : [...draft.diagnoses, saved],
    });
    setEditing(null);
  };
  const saveMedication = (edited: MedicationDraft) => {
    if (!draft) return;
    const existing = draft.medications.find((item) => item.id === edited.id);
    const previous = existing ?? newMedication(edited.id);
    const saved = saveFields(previous, edited, medicationFields);
    if (existing && medicationFields.every((field) => existing[field] === saved[field])) {
      setEditing(null);
      return;
    }
    commit({
      ...draft,
      medications: existing
        ? draft.medications.map((item) => item.id === edited.id ? saved : item)
        : [...draft.medications, saved],
    });
    setEditing(null);
  };
  const toggleDiagnosis = (id: string) => {
    if (!draft) return;
    commit({
      ...draft,
      diagnoses: draft.diagnoses.map((item) => item.id === id ? toggleIncluded(item) : item),
    });
  };
  const toggleMedication = (id: string) => {
    if (!draft) return;
    commit({
      ...draft,
      medications: draft.medications.map((item) => item.id === id ? toggleIncluded(item) : item),
    });
  };

  // Unsupported / no usable result.
  if (!view) {
    return (
      <MobilePageShell>
        <ResultsHeader
          count={documents.length}
          onBack={onBackToDocuments}
        />
        <section className="mt-6 rounded-2xl border border-warning-border bg-warning-background p-4">
          <div className="flex items-start gap-3">
            <CircleExclamationPoint aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning-text" />
            <div>
              <h2 className="text-base font-semibold text-warning-text">
                {UNSUPPORTED_RESULT_MESSAGE}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-warning-text">
                Your selected documents are still available. No demo
                results are shown.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" className="min-h-12 rounded-xl" onClick={onBackToDocuments}>
                  Back to documents
                </Button>
                {onRetry && (
                  <Button type="button" className="min-h-12 rounded-xl" onClick={onRetry}>
                    Try again
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>
      </MobilePageShell>
    );
  }

  const count = view.documents.length;
  const diagnoses = draft?.diagnoses ?? [];
  const medications = draft?.medications ?? [];
  const includedDiagnoses = diagnoses.filter((item) => item.included);
  const excludedDiagnoses = diagnoses.filter((item) => !item.included);
  const includedMedications = medications.filter((item) => item.included);
  const excludedMedications = medications.filter((item) => !item.included);
  const noClinical = diagnoses.length === 0 && medications.length === 0;
  const diagnosisCard = (item: DiagnosisDraft) => (
    <DiagnosisCard
      key={item.id} item={item} documents={view.documents}
      onViewSource={setPreviewDoc}
      onEdit={() => setEditing({ kind: "diagnosis", item })}
      onToggle={() => toggleDiagnosis(item.id)}
    />
  );
  const medicationCard = (item: MedicationDraft) => (
    <MedicationCard
      key={item.id} item={item} documents={view.documents}
      onViewSource={setPreviewDoc}
      onEdit={() => setEditing({ kind: "medication", item })}
      onToggle={() => toggleMedication(item.id)}
    />
  );

  return (
    <MobilePageShell>
      <ResultsHeader count={count} onBack={onBackToDocuments} />

      {/* Partial results. */}
      {view.partial && (
        <p className="mt-4 rounded-xl border border-warning-border bg-warning-background px-4 py-3 text-sm font-medium text-warning-text">
          Results are available for {view.processedCount} of{" "}
          {view.processedCount + view.failedCount} documents.{" "}
          {view.failedCount} document{view.failedCount === 1 ? "" : "s"} could
          not be processed.
        </p>
      )}

      {/* Patient identity — never invented; not "verified". */}
      <section className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4" aria-label="Patient identity">
        <div className="flex items-start gap-3">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <p className="text-sm leading-relaxed text-text-secondary">
            {view.identity.note}
          </p>
        </div>
      </section>

      {/* Warning summary. */}
      <WarningSummary warnings={view.warnings} />

      {/* Document list. */}
      <section className="mt-6" aria-labelledby="documents-heading">
        <h2 id="documents-heading" className="text-lg font-semibold text-text-primary">
          Documents
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {view.documents.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} onView={() => setPreviewDoc(doc)} />
          ))}
        </ul>
      </section>

      {/* Diagnoses. */}
      <section className="mt-8" aria-labelledby="diagnoses-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="diagnoses-heading" className="text-lg font-semibold text-text-primary">
            Diagnoses
          </h2>
          <span className="shrink-0 text-sm text-text-secondary">{includedDiagnoses.length}</span>
        </div>
        {diagnoses.length === 0 ? (
          <EmptyNote
            title="No diagnoses were identified in the extraction."
            body="Check the original document for missing information."
          />
        ) : (
          includedDiagnoses.length > 0 && <ul className="mt-3 flex flex-col gap-3">{includedDiagnoses.map(diagnosisCard)}</ul>
        )}
        <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl text-primary" onClick={() => setEditing({ kind: "diagnosis", item: newDiagnosis(`manual-diagnosis-${++manualId.current}`) })}>
          Add diagnosis
        </Button>
        {excludedDiagnoses.length > 0 && (
          <details className="mt-4 rounded-xl border border-border bg-surface-subtle p-3">
            <summary className="cursor-pointer text-sm font-medium text-text-primary">Excluded diagnoses ({excludedDiagnoses.length})</summary>
            <ul className="mt-3 flex flex-col gap-3">{excludedDiagnoses.map(diagnosisCard)}</ul>
          </details>
        )}
      </section>

      {/* Medications. */}
      <section className="mt-8" aria-labelledby="medications-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="medications-heading" className="text-lg font-semibold text-text-primary">
            Medications
          </h2>
          <span className="shrink-0 text-sm text-text-secondary">{includedMedications.length}</span>
        </div>
        {medications.length === 0 ? (
          <EmptyNote
            title="No medications were identified in the extraction."
            body="Check the original document for missing information."
          />
        ) : (
          includedMedications.length > 0 && <ul className="mt-3 flex flex-col gap-3">{includedMedications.map(medicationCard)}</ul>
        )}
        <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl text-primary" onClick={() => setEditing({ kind: "medication", item: newMedication(`manual-medication-${++manualId.current}`) })}>
          Add medication
        </Button>
        {excludedMedications.length > 0 && (
          <details className="mt-4 rounded-xl border border-border bg-surface-subtle p-3">
            <summary className="cursor-pointer text-sm font-medium text-text-primary">Excluded medications ({excludedMedications.length})</summary>
            <ul className="mt-3 flex flex-col gap-3">{excludedMedications.map(medicationCard)}</ul>
          </details>
        )}
      </section>

      {/* Neutral review note when no issues flagged (not "all correct"). */}
      {!noClinical && view.warnings.length === 0 && (
        <p className="mt-6 rounded-xl bg-surface-subtle p-4 text-sm leading-relaxed text-text-secondary">
          Review all extracted information before approval.
        </p>
      )}

      {/* Back to documents. */}
      <div className="mt-8">
        <Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={onBackToDocuments}>
          Back to documents
        </Button>
      </div>

      {/* Source preview — closing preserves results/selection/position. */}
      <Dialog open={previewDoc !== null} onOpenChange={(open) => { if (!open) setPreviewDoc(null); }}>
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="break-words">{previewDoc?.name ?? ""}</DialogTitle>
          </DialogHeader>
          {previewDoc ? <SourcePreview doc={previewDoc} /> : null}
        </DialogContent>
      </Dialog>
      {editing?.kind === "diagnosis" && (
        <DiagnosisEditor key={editing.item.id} item={editing.item} onSave={saveDiagnosis} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === "medication" && (
        <MedicationEditor key={editing.item.id} item={editing.item} onSave={saveMedication} onClose={() => setEditing(null)} />
      )}
    </MobilePageShell>
  );
}

/* ---------- header ---------- */

function ResultsHeader({ count, onBack }: { count: number; onBack: () => void }) {
  return (
    <header>
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Back" className="size-12 shrink-0 rounded-xl">
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Button>
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">PaperBridge</span>
      </div>
      <div className="mt-4 flex items-start justify-between gap-3">
        <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary">
          Review extracted information
        </h1>
        {/* Draft — extraction success ≠ clinical correctness. */}
        <span className="mt-1 shrink-0 rounded-full bg-warning-background px-3 py-1 text-xs font-semibold text-warning-text">
          Draft
        </span>
      </div>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Check the information against the original documents.
      </p>
      <p className="mt-2 text-sm text-text-secondary" aria-live="polite">
        {count} {count === 1 ? "document" : "documents"}
      </p>
    </header>
  );
}

/* ---------- warnings ---------- */

function WarningSummary({ warnings }: { warnings: ExtractionWarning[] }) {
  if (warnings.length === 0) {
    return (
      <section className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4" aria-label="Review notice">
        <p className="text-sm leading-relaxed text-text-secondary">
          Review all extracted information before approval.
        </p>
      </section>
    );
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-warning-border bg-warning-background p-4"
      aria-labelledby="warnings-heading"
    >
      <div className="flex items-start gap-3">
        <TriangleExclamationPoint aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning-text" />
        <div className="min-w-0 flex-1">
          <h2 id="warnings-heading" className="text-base font-semibold text-warning-text">
            {warnings.length} item{warnings.length === 1 ? "" : "s"} need your attention
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {warnings.map((w) => (
              <li key={w.id} className="text-sm leading-relaxed text-warning-text">
                {w.targetId ? (
                  <a
                    href={`#${w.targetId}`}
                    className="underline underline-offset-2"
                    onClick={(e) => { e.preventDefault(); scrollToId(w.targetId!); }}
                  >
                    {w.message}
                  </a>
                ) : (
                  w.message
                )}
                {w.sourceName ? (
                  <span className="block break-words text-xs opacity-80">
                    {w.sourceName}
                    {w.page ? ` · page ${w.page}` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function scrollToId(id: string) {
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "center",
  });
}

/* ---------- documents ---------- */

function DocumentRow({ doc, onView }: { doc: DocumentSummary; onView: () => void }) {
  return (
    <li id={`doc-${doc.id}`} className="flex scroll-mt-4 items-start gap-3 rounded-2xl border border-border bg-surface p-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
        <FileText aria-hidden="true" className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-sm font-medium text-text-primary" title={doc.name}>{doc.name}</span>
        <span className="text-xs text-text-secondary">{documentStatusLabel(doc.status)}</span>
        {typeof doc.pageCount === "number" ? (
          <span className="text-xs text-text-secondary">
            {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}
          </span>
        ) : null}
        {/* Document date only if extracted; backend provides none. */}
        <span className="text-xs text-text-secondary">Document date not identified.</span>
      </span>
      <Button type="button" variant="outline" size="sm" onClick={onView} aria-label={`View original ${doc.name}`} className="min-h-12 shrink-0 rounded-xl">
        View original
      </Button>
    </li>
  );
}

function documentStatusLabel(status: DocumentSummary["status"]): string {
  if (status === "processed") return "Processed";
  if (status === "failed") return "Processing failed";
  return "Status unavailable";
}

function EmptyNote({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-border bg-surface-subtle p-4">
      <p className="text-sm font-medium text-text-primary">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-text-secondary">{body}</p>
    </div>
  );
}

/* ---------- source preview ---------- */

function SourcePreview({ doc }: { doc: DocumentSummary }) {
  if (!doc.previewUrl) {
    return <p className="rounded-xl bg-surface-subtle p-4 text-sm text-text-secondary">Source preview unavailable for this document.</p>;
  }
  if (isImageDocument(doc.mimeType ?? "", doc.name)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={doc.previewUrl} alt={`Original ${doc.name}`} className="max-h-[70dvh] w-full rounded-xl object-contain" />
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-subtle p-6 text-center">
      <FileText aria-hidden="true" className="size-9 text-primary" />
      <a
        href={doc.previewUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open PDF ${doc.name}`}
        className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-text hover:bg-primary-hover"
      >
        Open PDF
      </a>
    </div>
  );
}

/* ---------- safe wrapper ---------- */

function safeView(response: ExtractionResponse, documents: SelectedDocument[]) {
  try {
    const view = toExtractionResultsView(response, documents);
    if (!view.hasUsableResult && view.documents.length === 0) return null;
    return view;
  } catch {
    return null; // unsupported shape; no raw JSON; no demo fallback
  }
}
