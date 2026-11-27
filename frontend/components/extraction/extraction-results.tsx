"use client";

import { useMemo, useState } from "react";

import {
  ArrowLeft,
  CircleExclamationPoint,
  FileText,
  Info,
  Stethoscope,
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
  toExtractionResultsView,
  UNSUPPORTED_RESULT_MESSAGE,
  type DiagnosisItem,
  type DocumentSummary,
  type ExtractionWarning,
  type MedicationItem,
} from "@/lib/extraction-results";
import type { ExtractionResponse } from "@/lib/extraction-adapter";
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
}: {
  response: ExtractionResponse;
  documents: SelectedDocument[];
  onBackToDocuments: () => void;
  onRetry?: () => void;
}) {
  const [previewDoc, setPreviewDoc] = useState<DocumentSummary | null>(null);

  const view = useMemo(
    () => safeView(response, documents),
    [response, documents],
  );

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
  const noClinical = view.diagnoses.length === 0 && view.medications.length === 0;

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
          <span className="shrink-0 text-sm text-text-secondary">
            {view.diagnoses.length}
          </span>
        </div>
        {view.diagnoses.length === 0 ? (
          <EmptyNote
            title="No diagnoses were identified in the extraction."
            body="Check the original document for missing information."
          />
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {view.diagnoses.map((d) => (
              <DiagnosisCard key={d.id} item={d} onViewSource={(src) => setPreviewDoc(src)} documents={view.documents} />
            ))}
          </ul>
        )}
      </section>

      {/* Medications. */}
      <section className="mt-8" aria-labelledby="medications-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="medications-heading" className="text-lg font-semibold text-text-primary">
            Medications
          </h2>
          <span className="shrink-0 text-sm text-text-secondary">
            {view.medications.length}
          </span>
        </div>
        {view.medications.length === 0 ? (
          <EmptyNote
            title="No medications were identified in the extraction."
            body="Check the original document for missing information."
          />
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {view.medications.map((m) => (
              <MedicationCard key={m.id} item={m} onViewSource={(src) => setPreviewDoc(src)} documents={view.documents} />
            ))}
          </ul>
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

/* ---------- clinical items ---------- */

function SourceChips({
  item,
  documents,
  onViewSource,
}: {
  item: { sourceName?: string; sourceDocumentId?: string; page?: number; sourceDate?: string };
  documents: DocumentSummary[];
  onViewSource: (doc: DocumentSummary) => void;
}) {
  const doc = item.sourceDocumentId
    ? documents.find((d) => d.id === item.sourceDocumentId)
    : undefined;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="text-xs text-text-secondary break-words">
        {item.sourceName ? `Source: ${item.sourceName}` : "Source document not identified"}
        {item.page ? ` · page ${item.page}` : ""}
        {item.sourceDate ? ` · ${item.sourceDate}` : ""}
      </span>
      {doc ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-9 rounded-lg"
          onClick={() => onViewSource(doc)}
          aria-label={`View source ${doc.name}`}
        >
          View source
        </Button>
      ) : (
        <span className="text-xs text-text-muted">Source preview unavailable</span>
      )}
    </div>
  );
}

function DiagnosisCard({
  item,
  documents,
  onViewSource,
}: {
  item: DiagnosisItem;
  documents: DocumentSummary[];
  onViewSource: (doc: DocumentSummary) => void;
}) {
  return (
    <li id={item.id} className="scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <Stethoscope aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-base leading-relaxed text-text-primary">{item.description}</p>
          {/* No certainty/status invented; original wording preserved. */}
          <SourceChips item={item} documents={documents} onViewSource={onViewSource} />
        </div>
      </div>
    </li>
  );
}

function MedicationCard({
  item,
  documents,
  onViewSource,
}: {
  item: MedicationItem;
  documents: DocumentSummary[];
  onViewSource: (doc: DocumentSummary) => void;
}) {
  return (
    <li id={item.id} className="scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <p className="break-words text-base font-semibold leading-relaxed text-text-primary">
        {item.substance ?? "Ingredient not identified"}
      </p>
      {/* Original full wording preserved; no unit conversion. */}
      <p className="mt-1 break-words text-sm leading-relaxed text-text-secondary">{item.text}</p>
      <dl className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
        <Field label="Strength" value={item.strength} missing="Strength not identified" />
        <Field label="Instructions" value={item.schedule} missing="Instructions not identified" />
      </dl>
      {item.missingFields.length > 0 && (
        <p className="mt-2 text-xs text-text-muted">
          Not identified by extraction (not necessarily unreadable). Check the original.
        </p>
      )}
      <SourceChips item={item} documents={documents} onViewSource={onViewSource} />
    </li>
  );
}

function Field({ label, value, missing }: { label: string; value: string | null; missing: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-medium text-text-secondary">{label}:</dt>
      <dd className="min-w-0 break-words text-text-primary">{value ?? <span className="text-text-muted">{missing}</span>}</dd>
    </div>
  );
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
