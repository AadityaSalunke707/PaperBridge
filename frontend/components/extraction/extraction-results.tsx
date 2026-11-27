"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleExclamationPoint,
  ClipboardCopy,
  Eye,
  FileText,
  TriangleExclamationPoint,
} from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { SourcePreview } from "@/components/extraction/source-preview";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import { formatFinalText } from "@/lib/approval-output";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
  analyzePatientScope,
  documentsOutsidePatient,
  type PatientIdentityComparison,
  type PatientScopeAnalysis,
} from "@/lib/patient-identity";
import {
  excludeDocumentItems,
  newDiagnosis,
  newMedication,
  restoreItems,
  saveFields,
  toggleIncluded,
  type DiagnosisDraft,
  type MedicationDraft,
  type ReviewDraft,
} from "@/lib/review-draft";
import type { SelectedDocument } from "@/types/documents";

/**
 * Mobile-first extraction-results screen. Displays REAL extracted
 * diagnoses + medications + document/field warnings; source-linked;
 * preserves original wording/source/dates where available; honest
 * empty/partial/unreadable/unsupported states. The current edited
 * draft feeds the inline final check and the approved copy screen.
 * No clinical reconciliation, invented data, or re-extraction here.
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
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectorPreview, setSelectorPreview] = useState<DocumentSummary | null>(null);
  const selectorEyeRef = useRef<HTMLButtonElement | null>(null);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<
    | { kind: "diagnosis"; item: DiagnosisDraft; isNew: boolean }
    | { kind: "medication"; item: MedicationDraft; isNew: boolean }
    | null
  >(null);
  const router = useRouter();
  const { clinical, updateDraft, setConfirmed, approve, clearSession } = usePatientSession();
  const [finishOpen, setFinishOpen] = useState(false);
  const [hasApprovedOnce, setHasApprovedOnce] = useState(() => Boolean(clinical?.approval));
  const [copied, setCopied] = useState<"diagnoses" | "medications" | "all" | null>(null);
  const [copyError, setCopyError] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  const [actionHeight, setActionHeight] = useState(0);
  const actionBarRef = useRef<HTMLDivElement>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const focusAfterApprove = useRef(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const diagnosisSectionRef = useRef<HTMLDetailsElement>(null);
  const medicationSectionRef = useRef<HTMLDetailsElement>(null);

  const view = useMemo(
    () => safeView(response, documents),
    [response, documents],
  );
  const draft = clinical?.response === response ? clinical.draft : null;
  const patientScope = useMemo(
    () => (view ? analyzePatientScope(view.identity.documents) : null),
    [view],
  );
  // null = not chosen yet; "all" = include everyone; otherwise the key of the one patient kept.
  const [patientChoice, setPatientChoice] = useState<string | null>(null);
  const leftOutIds = useRef<string[]>([]);
  const mustChoosePatient = Boolean(patientScope?.needsChoice) && patientChoice === null;
  const approved = clinical && clinical.approval?.revision === clinical.revision ? clinical.approval : null;
  const approvalRevisionRef = useRef(approved?.revision ?? null);
  useEffect(() => {
    approvalRevisionRef.current = approved?.revision ?? null;
  }, [approved]);
  useEffect(() => {
    const bar = actionBarRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => setActionHeight(bar.getBoundingClientRect().height));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [view]);
  useEffect(() => {
    if (approved && focusAfterApprove.current) {
      focusAfterApprove.current = false;
      copyButtonRef.current?.focus({ preventScroll: true });
    }
  }, [approved]);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);
  const closeSelector = () => {
    setFilterOpen(false);
    setSelectorPreview(null);
  };
  const returnToSelector = () => {
    setSelectorPreview(null);
    requestAnimationFrame(() => selectorEyeRef.current?.focus());
  };

  const commit = (next: ReviewDraft) => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setCopied(null);
    setCopyError("");
    setCopyFallback("");
    updateDraft(next);
    onDraftChange?.(next);
  };
  /** Applies "only this patient" / "include everyone", undoing the previous choice first. */
  const choosePatient = (choice: string) => {
    if (!draft || !patientScope) return;
    let next = restoreItems(draft, leftOutIds.current);
    leftOutIds.current = [];
    if (choice !== "all") {
      const result = excludeDocumentItems(next, documentsOutsidePatient(patientScope, choice));
      next = result.draft;
      leftOutIds.current = result.changedIds;
    }
    setPatientChoice(choice);
    commit(next);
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
  const startNewDiagnosis = () => {
    const item = newDiagnosis(`manual-diagnosis-${crypto.randomUUID()}`);
    const source = view?.documents.find((doc) => doc.id === selectedDocumentId)
      ?? (view?.documents.length === 1 ? view.documents[0] : undefined);
    if (source) item.source = { documentId: source.id, documentName: source.name };
    setEditing({ kind: "diagnosis", item, isNew: true });
  };
  const startNewMedication = () => {
    const item = newMedication(`manual-medication-${crypto.randomUUID()}`);
    const source = view?.documents.find((doc) => doc.id === selectedDocumentId)
      ?? (view?.documents.length === 1 ? view.documents[0] : undefined);
    if (source) item.source = { documentId: source.id, documentName: source.name };
    setEditing({ kind: "medication", item, isNew: true });
  };
  const copy = async (kind: "diagnoses" | "medications" | "all", text: string) => {
    if (!approved || !text) return;
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setCopied(null);
    setCopyError("");
    setCopyFallback("");
    try {
      await navigator.clipboard.writeText(text);
      if (approvalRevisionRef.current !== approved.revision) return;
      setCopied(kind);
      copyTimer.current = setTimeout(() => setCopied(null), 2200);
    } catch {
      if (approvalRevisionRef.current !== approved.revision) return;
      setCopyError("Copy failed. Select the text below and copy it manually.");
      setCopyFallback(text);
    }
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
  const activeDocumentId = view.documents.some((doc) => doc.id === selectedDocumentId)
    ? selectedDocumentId : null;
  const visibleDiagnoses = diagnoses.filter((item) =>
    activeDocumentId === null || item.source.documentId === activeDocumentId);
  const visibleMedications = medications.filter((item) =>
    activeDocumentId === null || item.source.documentId === activeDocumentId);
  const visibleWarnings = view.warnings.filter((warning) =>
    activeDocumentId === null || warning.sourceDocumentId === activeDocumentId);
  const includedDiagnoses = visibleDiagnoses.filter((item) => item.included);
  const includedMedications = visibleMedications.filter((item) => item.included);
  const finalText = draft ? formatFinalText(draft) : null;
  const toggleExpanded = (id: string) => {
    setExpandedItems((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const diagnosisCard = (item: DiagnosisDraft) => (
    <DiagnosisCard
      key={item.id} item={item}
      expanded={expandedItems.has(item.id)}
      onExpand={() => toggleExpanded(item.id)}
      onEdit={() => setEditing({ kind: "diagnosis", item, isNew: false })}
      onToggle={() => toggleDiagnosis(item.id)}
    />
  );
  const medicationCard = (item: MedicationDraft) => (
    <MedicationCard
      key={item.id} item={item}
      expanded={expandedItems.has(item.id)}
      onExpand={() => toggleExpanded(item.id)}
      onEdit={() => setEditing({ kind: "medication", item, isNew: false })}
      onToggle={() => toggleMedication(item.id)}
    />
  );

  return (
    <MobilePageShell>
      <ResultsHeader count={count} onBack={onBackToDocuments} status={approved ? "approved" : hasApprovedOnce ? "changed" : "draft"} />

      <Dialog open={filterOpen} onOpenChange={(open) => {
        setFilterOpen(open);
        if (!open) setSelectorPreview(null);
      }}>
        <DialogTrigger render={<Button type="button" variant="outline" className="mt-5 h-auto min-h-12 w-full justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-left whitespace-normal" />}>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-text-primary">Documents</span>
            <span className="mt-0.5 block break-words text-sm text-text-secondary [overflow-wrap:anywhere]">
              {activeDocumentId
                ? view.documents.find((doc) => doc.id === activeDocumentId)?.name
                : `All documents (${count})`}
            </span>
          </span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-primary" />
        </DialogTrigger>
        <DialogContent className="flex max-h-[80dvh] w-[calc(100%-32px)] max-w-[480px] flex-col gap-3 overflow-hidden rounded-2xl sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="break-words pr-11 text-lg">{selectorPreview ? selectorPreview.name : "Documents"}</DialogTitle>
          </DialogHeader>
          {selectorPreview ? (
            <div className="min-h-0 overflow-y-auto">
              <Button type="button" variant="outline" className="mb-3 min-h-11 rounded-xl" onClick={returnToSelector}>
                <ArrowLeft aria-hidden="true" className="size-4" /> Back to documents
              </Button>
              <SourcePreview doc={selectorPreview} />
            </div>
          ) : (
            <>
              <p className="text-sm text-text-secondary">Select a document to filter the review, or preview it without changing the filter.</p>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-label="Choose documents to review">
                <li>
                  <Button type="button" variant="outline" aria-pressed={activeDocumentId === null}
                    className="min-h-12 w-full justify-between gap-3 rounded-xl text-left whitespace-normal"
                    onClick={() => { setSelectedDocumentId(null); closeSelector(); }}>
                    <span className="min-w-0 break-words">All documents ({count})</span>
                    {activeDocumentId === null && <Check aria-hidden="true" className="size-5 shrink-0 text-primary" />}
                  </Button>
                </li>
                {view.documents.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} selected={activeDocumentId === doc.id}
                    otherPatient={patientScope?.flaggedDocumentIds.includes(doc.id) ?? false}
                    onSelect={() => { setSelectedDocumentId(doc.id); closeSelector(); }}
                    onView={(button) => { selectorEyeRef.current = button; setSelectorPreview(doc); }}
                  />
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>

      <nav aria-label="Review sections" className="mt-4 flex flex-wrap gap-2">
        <a href="#diagnoses-heading" onClick={() => { if (diagnosisSectionRef.current) diagnosisSectionRef.current.open = true; }} className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-3 text-sm font-medium text-primary hover:bg-primary-soft">Diagnoses ({includedDiagnoses.length})</a>
        <a href="#medications-heading" onClick={() => { if (medicationSectionRef.current) medicationSectionRef.current.open = true; }} className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-3 text-sm font-medium text-primary hover:bg-primary-soft">Medications ({includedMedications.length})</a>
      </nav>

      {patientScope?.needsChoice && (
        <PatientScopeChoice
          scope={patientScope} choice={patientChoice}
          onChoose={choosePatient} onScanOther={onBackToDocuments}
          documents={view.identity.documents} onViewDocument={(id) => {
            const doc = view.documents.find((entry) => entry.id === id);
            if (doc) setPreviewDoc(doc);
          }}
        />
      )}
      {view.identity.status === "unverified" && (
        <PatientIdentityCheck identity={view.identity} documents={view.documents} onViewDocument={setPreviewDoc} />
      )}

      {/* Warning summary. */}
      <WarningSummary warnings={visibleWarnings} documents={view.documents} onViewDocument={setPreviewDoc} onOpenDocuments={() => setFilterOpen(true)} />

      {/* Diagnoses. */}
      <section className="mt-8" aria-labelledby="diagnoses-heading">
        <details ref={diagnosisSectionRef} className="group" open>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            <h2 id="diagnoses-heading" className="min-w-0 flex-1 scroll-mt-6 text-lg font-semibold text-text-primary">Diagnoses</h2>
            <span className="text-sm text-text-secondary">{includedDiagnoses.length}</span>
            <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-primary group-open:rotate-180" />
          </summary>
          {visibleDiagnoses.length === 0 ? (
            <EmptyNote
              title={activeDocumentId ? "No diagnoses shown for this document." : "No diagnoses were identified in the extraction."}
              body="Check the original document for missing information."
            />
          ) : <ul className="mt-3 flex flex-col gap-2">{visibleDiagnoses.map(diagnosisCard)}</ul>}
          <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl text-primary" onClick={startNewDiagnosis}>
            Add diagnosis
          </Button>
        </details>
      </section>

      {/* Medications. */}
      <section className="mt-8" aria-labelledby="medications-heading">
        <details ref={medicationSectionRef} className="group" open>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            <h2 id="medications-heading" className="min-w-0 flex-1 scroll-mt-6 text-lg font-semibold text-text-primary">Medications</h2>
            <span className="text-sm text-text-secondary">{includedMedications.length}</span>
            <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-primary group-open:rotate-180" />
          </summary>
          {visibleMedications.length === 0 ? (
            <EmptyNote
              title={activeDocumentId ? "No medications shown for this document." : "No medications were identified in the extraction."}
              body="Check the original document for missing information."
            />
          ) : <ul className="mt-3 flex flex-col gap-2">{visibleMedications.map(medicationCard)}</ul>}
          <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl text-primary" onClick={startNewMedication}>
            Add medication
          </Button>
        </details>
      </section>

      {/* One approval for the included items reviewed in the sections above. */}
      <section className="mt-8" aria-labelledby="approval-heading">
        <h2 id="approval-heading" className="text-lg font-semibold text-text-primary">
          {approved ? "Approved · Ready to copy" : "Approve all included information"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          Approval includes all included diagnoses and medications across every document, even when a document filter is selected.
        </p>
        {approved && <p className="mt-3 inline-flex items-center gap-2 rounded-xl bg-success-background px-3 py-2 text-sm font-semibold text-success-text">
          <Check aria-hidden="true" className="size-5" /> Approved · Ready to copy
        </p>}
      </section>

      {/* Session actions stay outside the copy bar so copying remains the next step. */}
      <div className="mt-8 flex flex-col gap-2">
        <Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={onBackToDocuments}>
          Back to documents
        </Button>
        {approved && (
          <Dialog open={finishOpen} onOpenChange={setFinishOpen}>
            <DialogTrigger render={<Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" />}>
              Finish session
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl">
              <DialogHeader><DialogTitle className="pr-11 text-lg">Finish session?</DialogTitle></DialogHeader>
              <p className="text-base leading-relaxed">
                This clears the current temporary session on this device. Text already copied to the clipboard is not cleared automatically.
              </p>
              <div className="flex flex-col gap-2">
                <Button type="button" variant="outline" className="min-h-12" onClick={() => setFinishOpen(false)}>Keep session</Button>
                <Button type="button" className="min-h-12" onClick={() => {
                  setFinishOpen(false);
                  clearSession();
                  router.replace("/");
                }}>Finish session</Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
      <div aria-hidden="true" style={{ height: actionHeight }} />

      <div ref={actionBarRef} className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-h-[70dvh] w-full max-w-md flex-col gap-2 overflow-y-auto border-t border-border bg-background/95 pt-3 pr-[calc(env(safe-area-inset-right)+1.25rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pl-[calc(env(safe-area-inset-left)+1.25rem)] shadow-[0_-4px_16px_rgba(20,36,58,0.06)] backdrop-blur-sm">
        {approved ? (
          <>
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm font-semibold text-success-text">
              <Check aria-hidden="true" className="size-5 shrink-0" /> Approved · Ready to copy
            </p>
            <div className="flex flex-wrap gap-2">
              {approved.diagnosesText && (
                <Button ref={copyButtonRef} type="button" className="min-h-11 min-w-0 flex-1 rounded-xl px-3 whitespace-normal" onClick={() => copy("diagnoses", approved.diagnosesText)}>
                  <ClipboardCopy aria-hidden="true" className="size-4" />
                  {copied === "diagnoses" ? "Copied" : "Copy diagnoses"}
                </Button>
              )}
              {approved.medicationsText && (
                <Button ref={!approved.diagnosesText ? copyButtonRef : undefined} type="button" className="min-h-11 min-w-0 flex-1 rounded-xl px-3 whitespace-normal" onClick={() => copy("medications", approved.medicationsText)}>
                  <ClipboardCopy aria-hidden="true" className="size-4" />
                  {copied === "medications" ? "Copied" : "Copy medications"}
                </Button>
              )}
            </div>
            {approved.diagnosesText && approved.medicationsText && (
              <Button type="button" variant="outline" className="min-h-11 w-full rounded-xl text-primary" onClick={() => copy("all", approved.combinedText)}>
                {copied === "all" ? "Copied" : "Copy all"}
              </Button>
            )}
            {copied && <p role="status" className="text-sm text-success-text">{copied === "all" ? "All information" : copied === "diagnoses" ? "Diagnoses" : "Medications"} copied.</p>}
            {copyError && <p role="alert" className="text-sm text-danger-text">{copyError}</p>}
            {copyFallback && (
              <label className="text-sm font-medium text-text-primary">
                Text to copy manually
                <textarea readOnly value={copyFallback} onFocus={(event) => event.currentTarget.select()} className="mt-1 h-28 w-full resize-y rounded-xl border border-border bg-surface p-3 text-base text-text-primary" />
              </label>
            )}
          </>
        ) : (
          <>
            {hasApprovedOnce && <p role="status" className="text-sm font-semibold text-warning-text">Draft · Review changes</p>}
            {activeDocumentId && (
              <Button type="button" variant="outline" className="min-h-11 w-full rounded-xl text-primary" onClick={() => {
                setSelectedDocumentId(null);
                requestAnimationFrame(() => scrollToId("diagnoses-heading"));
              }}>
                Show all before approval
              </Button>
            )}
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-text-primary">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                checked={clinical?.confirmed ?? false} disabled={!finalText?.combinedText || mustChoosePatient}
                onChange={(event) => setConfirmed(event.target.checked)} />
              <span>I reviewed all included diagnoses and medications across every document, including those hidden by the filter, against the originals.</span>
            </label>
            <Button type="button" className="min-h-12 w-full rounded-xl whitespace-normal" disabled={!clinical?.confirmed || !finalText?.combinedText || mustChoosePatient}
              onClick={() => {
                if (approve()) {
                  focusAfterApprove.current = true;
                  setHasApprovedOnce(true);
                }
              }}>
              Approve all included information
            </Button>
            {mustChoosePatient && <p role="status" className="text-sm font-semibold text-danger-text">Choose which patient to include before approving.</p>}
            {!mustChoosePatient && !finalText?.combinedText && <p className="text-sm text-text-secondary">Select or add information before approving.</p>}
          </>
        )}
      </div>

      {/* Source preview — closing preserves results/selection/position. */}
      <Dialog open={previewDoc !== null} onOpenChange={(open) => { if (!open) setPreviewDoc(null); }}>
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="break-words pr-11">{previewDoc?.name ?? ""}</DialogTitle>
          </DialogHeader>
          {previewDoc ? <SourcePreview doc={previewDoc} /> : null}
        </DialogContent>
      </Dialog>
      {editing?.kind === "diagnosis" && (
        <DiagnosisEditor key={editing.item.id} item={editing.item} isNew={editing.isNew} onSave={saveDiagnosis} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === "medication" && (
        <MedicationEditor key={editing.item.id} item={editing.item} isNew={editing.isNew} onSave={saveMedication} onClose={() => setEditing(null)} />
      )}
    </MobilePageShell>
  );
}

/* ---------- header ---------- */

function ResultsHeader({ count, onBack, status = "draft" }: { count: number; onBack: () => void; status?: "draft" | "changed" | "approved" }) {
  return (
    <header>
      <div className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" onClick={onBack} aria-label="Back" className="size-12 shrink-0 rounded-xl">
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Button>
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">PaperBridge</span>
      </div>
      <span className={`mt-4 inline-flex w-fit rounded-full px-3 py-1 text-xs font-semibold ${status === "approved" ? "bg-success-background text-success-text" : "bg-warning-background text-warning-text"}`}>
        {status === "approved" ? "Approved · Ready to copy" : status === "changed" ? "Draft · Review changes" : "Draft · Not approved"}
      </span>
      <h1 className="mt-3 text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary">
        Review extracted information
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Check the information against the original documents.
      </p>
      <p className="mt-2 text-sm text-text-secondary" aria-live="polite">
        {count} {count === 1 ? "document" : "documents"}
      </p>
    </header>
  );
}

function PatientScopeChoice({
  scope, choice, onChoose, onScanOther, documents, onViewDocument,
}: {
  documents: PatientIdentityComparison["documents"];
  onViewDocument: (documentId: string) => void;
  scope: PatientScopeAnalysis;
  choice: string | null;
  onChoose: (choice: string) => void;
  onScanOther: () => void;
}) {
  const names = scope.groups.map((group) => group.name).join(", ");
  const kept = scope.groups.find((group) => group.key === choice);
  return (
    <section className="mt-4 rounded-xl border border-danger-text/25 bg-danger-background px-3 py-3 text-danger-text" aria-labelledby="patient-scope-heading">
      <div className="flex items-center gap-2">
        <TriangleExclamationPoint aria-hidden="true" className="size-5 shrink-0" />
        <h2 id="patient-scope-heading" className="font-semibold">Documents from more than one patient</h2>
      </div>
      {scope.mainName ? (
        <p className="mt-2 text-sm leading-relaxed">
          Most documents ({scope.groups[0].documentIds.length}) are for <strong>{scope.mainName}</strong>.{" "}
          {scope.flaggedDocumentIds.length} {scope.flaggedDocumentIds.length === 1 ? "document looks" : "documents look"} like a different patient and {scope.flaggedDocumentIds.length === 1 ? "is" : "are"} marked red in the document list.
        </p>
      ) : (
        <p className="mt-2 text-sm leading-relaxed">Names read: {names}. No patient has more documents than the others. Choose which one to review.</p>
      )}
      <details className="mt-2 border-t border-current/20 pt-1">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Names read from each document</summary>
        <ul className="flex flex-col gap-1 pb-1 text-sm">
          {documents.map((doc) => (
            <li key={doc.documentId} className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                {doc.documentName}: {doc.patientName ? doc.patientName.name : "name not identified"}
              </span>
              <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-lg" onClick={() => onViewDocument(doc.documentId)} aria-label={`Preview ${doc.documentName}`}>Preview</Button>
            </li>
          ))}
        </ul>
      </details>
      {choice === null ? (
        <div className="mt-3 flex flex-col gap-2">
          {scope.groups.map((group, index) => (
            <Button key={group.key} type="button" variant={index === 0 && scope.mainKey ? "default" : "outline"}
              className="min-h-12 w-full rounded-xl whitespace-normal [overflow-wrap:anywhere]" onClick={() => onChoose(group.key)}>
              Only {group.name}
            </Button>
          ))}
          <Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={() => onChoose("all")}>Include everyone</Button>
          <Button type="button" variant="ghost" className="min-h-12 w-full rounded-xl" onClick={onScanOther}>Scan other pages</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 flex-1 text-sm font-semibold">
            {kept ? `Only ${kept.name} is included.` : "Everyone is included."}
          </p>
          <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={() => onChoose(choice === "all" && scope.mainKey ? scope.mainKey : "all")}>
            {choice === "all" ? (scope.mainName ? `Only ${scope.mainName}` : "Change") : "Include everyone"}
          </Button>
        </div>
      )}
    </section>
  );
}

function PatientIdentityCheck({
  identity, documents, onViewDocument,
}: {
  identity: PatientIdentityComparison;
  documents: DocumentSummary[];
  onViewDocument: (doc: DocumentSummary) => void;
}) {
  const mismatch = identity.status === "possible-mismatch";
  const tone = mismatch
    ? "border-danger-text/25 bg-danger-background text-danger-text"
    : "border-warning-border bg-warning-background text-warning-text";
  const affected = identity.status === "unverified"
    ? identity.documents.filter((doc) => !doc.patientName)
    : identity.documents;
  return (
    <section className={`mt-4 rounded-xl border px-3 py-3 ${tone}`} aria-labelledby="identity-heading">
      <div className="flex items-center gap-2">
        <TriangleExclamationPoint aria-hidden="true" className="size-5 shrink-0" />
        <h2 id="identity-heading" className="font-semibold">
          {mismatch ? "Conflicting patient names" : identity.status === "unverified" ? "Patient name missing" : "Patient identity needs review"}
        </h2>
      </div>
      <p className="mt-2 text-sm leading-relaxed">{identity.note}</p>
      {affected.length > 0 && (
        <>
          <p className="mt-2 text-sm font-medium">{mismatch ? "Documents with conflicting names:" : "Affected documents:"}</p>
          <ul className="mt-1 list-inside list-disc text-sm">
            {affected.map((doc) => (
              <li key={doc.documentId} className="break-words [overflow-wrap:anywhere]">{doc.documentName}</li>
            ))}
          </ul>
        </>
      )}
      {identity.documents.length > 0 && (
        <details className="mt-3 border-t border-current/20 pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center rounded py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">
            Review patient details
          </summary>
          <ul className="mt-2 flex flex-col gap-3 pb-1">
            {identity.documents.map((doc, index) => {
              const sourceDoc = documents.find((source) => source.id === doc.documentId);
              return (
                <li key={doc.documentId} className="min-w-0 text-sm">
                  <span className="block break-words font-medium [overflow-wrap:anywhere]">Document {index + 1}: {doc.documentName}</span>
                  <span className="mt-1 block break-words">
                    {doc.patientName ? `Name read: ${doc.patientName.name} · Page ${doc.patientName.page}` : "Patient name not identified"}
                  </span>
                  {sourceDoc && (
                    <Button type="button" variant="outline" className="mt-2 min-h-11 max-w-full rounded-lg whitespace-normal [overflow-wrap:anywhere]"
                      onClick={() => onViewDocument(sourceDoc)}>
                      Preview {doc.documentName}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

/* ---------- warnings ---------- */

function WarningSummary({
  warnings, documents, onViewDocument, onOpenDocuments,
}: {
  warnings: ExtractionWarning[];
  documents: DocumentSummary[];
  onViewDocument: (doc: DocumentSummary) => void;
  onOpenDocuments: () => void;
}) {
  if (warnings.length === 0) return null;
  return (
    <section aria-labelledby="review-checks-heading" className="mt-4 rounded-xl border border-warning-border bg-warning-background px-4 py-3">
      <h2 id="review-checks-heading" className="flex items-center gap-2 text-sm font-semibold text-warning-text">
        <TriangleExclamationPoint aria-hidden="true" className="size-4 shrink-0" />
        {warnings.length} {warnings.length === 1 ? "check" : "checks"} before using this draft
      </h2>
      <p className="mt-1 text-sm text-warning-text">Open the source and verify the affected information.</p>
      <ul className="mt-2 divide-y divide-warning-border">
        {warnings.map((warning) => {
          const doc = documents.find((entry) => entry.id === warning.sourceDocumentId);
          const medicationIssue = warning.targetId === "medications-heading";
          const failed = warning.id.startsWith("warn-failed-");
          const title = failed
            ? "Document could not be processed"
            : medicationIssue
              ? "Medication detail not detected"
              : warning.message.startsWith("OCR marked text as unclear")
                ? "Text may be unclear"
                : warning.message.startsWith("No readable OCR text")
                  ? "Page may be unreadable"
                  : "Extraction needs checking";
          return (
              <li key={warning.id} className="py-3 text-sm leading-relaxed text-warning-text">
              <p className="font-semibold">{title}</p>
              {doc && <p className="mt-1 break-words text-xs">Source: {doc.name}</p>}
              <p className="mt-1 break-words">{warning.message}</p>
              {warning.page && <p className="mt-1">Page {warning.page}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {doc && <Button type="button" variant="outline" className="min-h-11 rounded-lg" onClick={() => onViewDocument(doc)} aria-label={`View source ${doc.name}`}>View source</Button>}
                {medicationIssue && <Button type="button" variant="outline" className="min-h-11 rounded-lg" onClick={() => scrollToId("medications-heading")}>Go to medications</Button>}
                  {!doc && !medicationIssue && warning.targetId && (
                    <Button type="button" variant="outline" className="min-h-11 rounded-lg" onClick={onOpenDocuments}>Go to documents</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function scrollToId(id: string) {
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const target = document.getElementById(id);
  const section = target?.closest("details");
  if (section) section.open = true;
  target?.scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "center",
  });
}

/* ---------- documents ---------- */

function DocumentRow({ doc, selected, otherPatient = false, onSelect, onView }: {
  doc: DocumentSummary;
  selected: boolean;
  /** Its patient name differs from the main patient's: marked red. */
  otherPatient?: boolean;
  onSelect: () => void;
  onView: (button: HTMLButtonElement) => void;
}) {
  return (
    <li className={`min-w-0 rounded-xl border p-2 ${otherPatient ? "border-danger-text/40 bg-danger-background" : "border-border bg-surface"}`}>
      <div className="flex min-w-0 items-center gap-1">
        <Button type="button" variant="ghost" aria-pressed={selected} onClick={onSelect}
          className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 px-2 py-2 text-left whitespace-normal"
          aria-label={`Filter by ${doc.name}, ${documentStatusLabel(doc.status)}`}>
          <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-medium leading-snug text-text-primary [overflow-wrap:anywhere]" title={doc.name}>{doc.name}</span>
            <span className="mt-1 block text-xs text-text-secondary">
              {documentStatusLabel(doc.status)}
              {typeof doc.pageCount === "number" ? ` · ${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"}` : ""}
            </span>
            {otherPatient && <span className="mt-1 block text-xs font-semibold text-danger-text">Different patient name</span>}
          </span>
          {selected && <Check aria-hidden="true" className="size-5 shrink-0 text-primary" />}
        </Button>
        <Button type="button" variant="ghost" size="icon" onClick={(event) => onView(event.currentTarget)}
          aria-label={`Preview ${doc.name}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-primary">
          <Eye aria-hidden="true" className="size-5" />
        </Button>
      </div>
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
