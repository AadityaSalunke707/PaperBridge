"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleExclamationPoint,
  Eye,
  FileText,
  Pencil,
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
  type PatientIdentityComparison,
} from "@/lib/patient-identity";
import {
  draftForPatientGroup,
  newDiagnosis,
  newMedication,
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
  const [editingSection, setEditingSection] = useState<"diagnoses" | "medications" | null>(null);
  const [workingDraft, setWorkingDraft] = useState<ReviewDraft | null>(null);
  const [editing, setEditing] = useState<
    | { kind: "diagnosis"; item: DiagnosisDraft; isNew: boolean }
    | { kind: "medication"; item: MedicationDraft; isNew: boolean }
    | null
  >(null);
  const router = useRouter();
  const { clinical, updateDraft, setGroupConfirmed, approveGroup, setGroupAssignment, clearSession } = usePatientSession();
  const [finishOpen, setFinishOpen] = useState(false);
  type Section = "diagnoses" | "medications" | "all";
  const [copied, setCopied] = useState<Section | null>(null);
  const [copyError, setCopyError] = useState<Section | null>(null);
  const [copying, setCopying] = useState<Section | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [showGrouping, setShowGrouping] = useState(false);
  const copyAttemptRef = useRef(0);

  const view = useMemo(
    () => safeView(response, documents),
    [response, documents],
  );
  const draft = clinical?.response === response ? clinical.draft : null;
  const patientScope = useMemo(
    () => (view ? analyzePatientScope(view.identity.documents) : null),
    [view],
  );
  const groups = useMemo(() => {
    if (!patientScope) return [];
    const overrides = clinical?.groupOverrides ?? {};
    const proposed = patientScope.groups.map((group) => ({
      key: group.key, name: group.name, documentIds: [] as string[],
    })).sort((a, b) => {
      const firstIndex = (key: string) => (view?.identity.documents ?? []).findIndex((doc) =>
        patientScope.groups.find((group) => group.key === key)?.documentIds.includes(doc.documentId));
      return firstIndex(a.key) - firstIndex(b.key);
    });
    const unclear = { key: "__unclear__", name: "Patient unclear", documentIds: [] as string[] };
    for (const doc of view?.identity.documents ?? []) {
      const proposedKey = patientScope.groups.find((group) => group.documentIds.includes(doc.documentId))?.key;
      const assigned = Object.hasOwn(overrides, doc.documentId) ? overrides[doc.documentId] : proposedKey;
      const group = proposed.find((entry) => entry.key === assigned);
      (group ?? unclear).documentIds.push(doc.documentId);
    }
    const unattributed = [...(draft?.diagnoses ?? []), ...(draft?.medications ?? [])].some((item) =>
      !item.source.documentId && (item.origin === "extracted" || !item.source.patientGroupKey));
    const unassignedWarnings = view?.warnings.some((warning) => !warning.sourceDocumentId);
    return [...proposed.filter((group) => group.documentIds.length), ...(unclear.documentIds.length || unattributed || unassignedWarnings ? [unclear] : [])];
  }, [patientScope, view, draft, clinical?.groupOverrides]);
  const activeKey = openGroup === "__none__" ? null
    : groups.some((group) => group.key === openGroup) ? openGroup : groups[0]?.key ?? null;
  const activeGroup = groups.find((group) => group.key === activeKey);
  const groupDraft = draft && activeGroup && activeKey && activeKey !== "__unclear__"
    ? draftForPatientGroup(draft, activeKey, activeGroup.documentIds) : null;
  const finalText = groupDraft ? formatFinalText(groupDraft) : null;
  const approved = activeKey && finalText && clinical?.groupApprovals[activeKey]?.combinedText === finalText.combinedText
    ? clinical.groupApprovals[activeKey] : null;
  const returnToSelector = () => {
    setSelectorPreview(null);
    requestAnimationFrame(() => selectorEyeRef.current?.focus());
  };

  const commit = (next: ReviewDraft) => {
    copyAttemptRef.current++;
    setCopying(null);
    setCopied(null);
    setCopyError(null);
    updateDraft(next, activeKey ?? undefined);
    onDraftChange?.(next);
  };
  const beginSection = (section: Section) => {
    if (!draft || !groupDraft || section === "all") return;
    setSelectedDocumentId(null);
    setWorkingDraft(draft);
    setEditingSection(section);
  };
  const saveSection = () => {
    if (workingDraft && editingSection) {
      commit(workingDraft);
    }
    setEditingSection(null);
    setSelectedDocumentId(null);
    setWorkingDraft(null);
  };
  const cancelSection = () => {
    setEditingSection(null);
    setSelectedDocumentId(null);
    setWorkingDraft(null);
  };
  const saveDiagnosis = (edited: DiagnosisDraft) => {
    if (!workingDraft) return;
    const existing = workingDraft.diagnoses.find((item) => item.id === edited.id);
    const previous = existing ?? newDiagnosis(edited.id);
    const saved = saveFields(previous, edited, diagnosisFields);
    if (existing && diagnosisFields.every((field) => existing[field] === saved[field])) {
      setEditing(null);
      return;
    }
    setWorkingDraft({
      ...workingDraft,
      diagnoses: existing
        ? workingDraft.diagnoses.map((item) => item.id === edited.id ? saved : item)
        : [...workingDraft.diagnoses, saved],
    });
    setEditing(null);
  };
  const saveMedication = (edited: MedicationDraft) => {
    if (!workingDraft) return;
    const existing = workingDraft.medications.find((item) => item.id === edited.id);
    const previous = existing ?? newMedication(edited.id);
    const saved = saveFields(previous, edited, medicationFields);
    if (existing && medicationFields.every((field) => existing[field] === saved[field])) {
      setEditing(null);
      return;
    }
    setWorkingDraft({
      ...workingDraft,
      medications: existing
        ? workingDraft.medications.map((item) => item.id === edited.id ? saved : item)
        : [...workingDraft.medications, saved],
    });
    setEditing(null);
  };
  const toggleDiagnosis = (id: string) => {
    if (!workingDraft) return;
    setWorkingDraft({
      ...workingDraft,
      diagnoses: workingDraft.diagnoses.map((item) => item.id === id ? toggleIncluded(item) : item),
    });
  };
  const toggleMedication = (id: string) => {
    if (!workingDraft) return;
    setWorkingDraft({
      ...workingDraft,
      medications: workingDraft.medications.map((item) => item.id === id ? toggleIncluded(item) : item),
    });
  };
  const startNewDiagnosis = () => {
    const item = newDiagnosis(`manual-diagnosis-${crypto.randomUUID()}`);
    const source = activeGroup?.documentIds.length === 1
      ? view?.documents.find((doc) => doc.id === activeGroup.documentIds[0]) : undefined;
    if (source) item.source = { documentId: source.id, documentName: source.name };
    if (activeKey) item.source.patientGroupKey = activeKey;
    setEditing({ kind: "diagnosis", item, isNew: true });
  };
  const startNewMedication = () => {
    const item = newMedication(`manual-medication-${crypto.randomUUID()}`);
    const source = activeGroup?.documentIds.length === 1
      ? view?.documents.find((doc) => doc.id === activeGroup.documentIds[0]) : undefined;
    if (source) item.source = { documentId: source.id, documentName: source.name };
    if (activeKey) item.source.patientGroupKey = activeKey;
    setEditing({ kind: "medication", item, isNew: true });
  };
  const copy = async (kind: Section, text: string) => {
    if (!approved || !text || copying) return;
    const attempt = ++copyAttemptRef.current;
    setCopying(kind);
    setCopyError(null);
    setCopied(null);
    try {
      await navigator.clipboard.writeText(text);
      if (copyAttemptRef.current === attempt) {
        setCopied(kind);
      }
    } catch {
      if (copyAttemptRef.current === attempt) {
        setCopyError(kind);
      }
    } finally {
      if (copyAttemptRef.current === attempt) setCopying(null);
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
  const canEditItem = (item: DiagnosisDraft | MedicationDraft) =>
    (!selectedDocumentId || item.source.documentId === selectedDocumentId) &&
    Boolean(activeGroup && activeKey !== "__unclear__" &&
      (item.origin === "manual" ? item.source.patientGroupKey === activeKey
        : item.source.documentId && activeGroup.documentIds.includes(item.source.documentId)));
  const editDiagnoses = workingDraft?.diagnoses.filter(canEditItem) ?? [];
  const editMedications = workingDraft?.medications.filter(canEditItem) ?? [];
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
      <ResultsHeader count={count} onBack={onBackToDocuments} />

      {patientScope?.needsChoice && (
        <p className="mt-5 flex items-center gap-2 rounded-xl border border-warning-border bg-warning-background px-3 py-2 text-sm text-warning-text">
          <TriangleExclamationPoint aria-hidden="true" className="size-4 shrink-0" />
          Different patient names detected. Review each patient separately.
        </p>
      )}
      {patientScope?.needsChoice && <div className="mt-1">
        <Button type="button" variant="ghost" className="min-h-11 px-1 text-sm text-primary"
          aria-expanded={showGrouping} aria-controls="grouping-controls"
          onClick={() => setShowGrouping((open) => !open)}>Check grouping</Button>
        {showGrouping && <div id="grouping-controls" className="space-y-3 px-1 pb-2 text-sm">
          <p className="text-text-secondary">Names are extracted, not verified. Move a document if names are spelled differently or its proposed group is wrong.</p>
          {view.identity.documents.map((doc) => {
            const proposed = patientScope.groups.find((group) => group.documentIds.includes(doc.documentId))?.key;
            const assigned = Object.hasOwn(clinical?.groupOverrides ?? {}, doc.documentId)
              ? clinical?.groupOverrides[doc.documentId] : proposed;
            return <label key={doc.documentId} className="block break-words text-text-primary [overflow-wrap:anywhere]">
              {doc.documentName}
              <select value={assigned ?? "__unclear__"} disabled={editingSection !== null || copying !== null}
                className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-2 text-base"
                onChange={(event) => {
                  setGroupAssignment(doc.documentId, event.target.value === "__unclear__" ? null : event.target.value, assigned ?? null);
                }}>
                {patientScope.groups.map((group) => <option key={group.key} value={group.key}>{group.name}</option>)}
                <option value="__unclear__">Patient unclear</option>
              </select>
            </label>;
          })}
        </div>}
      </div>}
      <Dialog open={filterOpen} onOpenChange={(open) => {
        setFilterOpen(open);
        if (!open) setSelectorPreview(null);
      }}>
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
              <p className="text-sm text-text-secondary">
                {editingSection ? "Preview a document or show only its items while editing." : "Preview the original documents without changing the review text."}
              </p>
              {editingSection && <Button type="button" variant="outline" aria-pressed={selectedDocumentId === null}
                className="min-h-11 w-full rounded-xl" onClick={() => { setSelectedDocumentId(null); setFilterOpen(false); }}>
                Show all items
              </Button>}
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-label="Original documents">
                {view.documents.filter((doc) => activeGroup?.documentIds.includes(doc.id)).map((doc) => (
                  <DocumentRow key={doc.id} doc={doc}
                    selected={editingSection ? selectedDocumentId === doc.id : undefined}
                    onSelect={editingSection ? () => { setSelectedDocumentId(doc.id); setFilterOpen(false); } : undefined}
                    onView={(button) => { selectorEyeRef.current = button; setSelectorPreview(doc); }}
                  />
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>

      {groups.map((group, index) => {
        const expanded = activeKey === group.key;
        const unclear = group.key === "__unclear__";
        const currentDraft = draft && !unclear ? draftForPatientGroup(draft, group.key, group.documentIds) : null;
        const text = currentDraft ? formatFinalText(currentDraft) : null;
        const unassigned = unclear && draft ? formatFinalText({
          diagnoses: draft.diagnoses.filter((item) => !item.source.documentId && !item.source.patientGroupKey ||
            item.origin === "extracted" && Boolean(item.source.documentId && group.documentIds.includes(item.source.documentId))),
          medications: draft.medications.filter((item) => !item.source.documentId && !item.source.patientGroupKey ||
            item.origin === "extracted" && Boolean(item.source.documentId && group.documentIds.includes(item.source.documentId))),
        }) : null;
        const saved = clinical?.groupApprovals[group.key];
        const groupApproved = !unclear && saved && text?.combinedText === saved.combinedText ? saved : null;
        return <section key={group.key} className="mt-4 rounded-2xl border border-border bg-surface p-4">
          <button type="button" aria-expanded={expanded} aria-controls={`group-${index}`}
            className="flex min-h-12 w-full items-center gap-3 text-left text-text-primary focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
            disabled={copying !== null || editingSection !== null}
            onClick={() => { setOpenGroup(expanded ? "__none__" : group.key); setSelectedDocumentId(null); setCopied(null); setCopyError(null); }}>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-lg font-bold leading-snug text-text-primary [overflow-wrap:anywhere]">{group.name}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-text-secondary">
                {group.documentIds.length} {group.documentIds.length === 1 ? "document" : "documents"} ·{" "}
                {groupApproved ? <span className="inline-flex items-center gap-1 font-semibold text-success-text">
                  <Check aria-hidden="true" className="size-4" /> Approved
                </span> : "Not approved"}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className={`size-5 shrink-0 self-center text-primary ${expanded ? "rotate-180" : ""}`} />
          </button>
          {expanded && <div id={`group-${index}`} className="mt-4 border-t border-border pt-4">
            {unclear && <>
              <p className="text-sm text-warning-text">These documents have no usable patient name. Review the originals; unassigned information cannot be copied here.</p>
              {view.identity.status === "unverified" &&
                <PatientIdentityCheck identity={view.identity} documents={view.documents} onViewDocument={setPreviewDoc} />}
            </>}
            <details className="group mt-3">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-primary focus-visible:rounded focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
                Original documents ({group.documentIds.length})
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
              </summary>
              <ul className="space-y-1 pb-2">
                {group.documentIds.map((id) => {
                  const doc = view.documents.find((entry) => entry.id === id);
                  return doc && <li key={id} className="flex min-w-0 items-center gap-2 border-t border-border">
                    <span className="min-w-0 flex-1 break-words text-sm text-text-secondary [overflow-wrap:anywhere]">{doc.name}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-lg text-primary"
                      aria-label={`Preview ${doc.name}`} onClick={() => setPreviewDoc(doc)}>
                      <Eye aria-hidden="true" className="size-5" />
                    </Button>
                  </li>;
                })}
              </ul>
            </details>
            <WarningSummary warnings={view.warnings.filter((warning) =>
              warning.sourceDocumentId ? group.documentIds.includes(warning.sourceDocumentId) : unclear)}
              documents={view.documents} onViewDocument={setPreviewDoc} onOpenDocuments={() => setFilterOpen(true)} />
            {unclear && unassigned && (unassigned.diagnosesText || unassigned.medicationsText) && (
              <div className="mt-4 text-sm text-text-secondary">
                <p className="font-medium">Unassigned information · Not available to copy</p>
                {unassigned.diagnosesText && <section className="mt-3">
                  <h3 className="font-semibold">Diagnoses</h3>
                  <ul className="mt-1 space-y-2">{unassigned.diagnosesText.split("\n").map((line, i) =>
                    <li key={i} className="break-words pl-5 -indent-5 [overflow-wrap:anywhere]">{line}</li>)}</ul>
                </section>}
                {unassigned.medicationsText && <section className="mt-3">
                  <h3 className="font-semibold">Medications</h3>
                  <ul className="mt-1 space-y-2">{unassigned.medicationsText.split("\n").map((line, i) =>
                    <li key={i} className="break-words pl-5 -indent-5 [overflow-wrap:anywhere]">{line}</li>)}</ul>
                </section>}
              </div>
            )}
            {unclear ? null : (
              <>

      {(["diagnoses", "medications"] as const).map((section) => {
        const label = section === "diagnoses" ? "Diagnoses" : "Medications";
        const text = finalText?.[section === "diagnoses" ? "diagnosesText" : "medicationsText"] ?? "";
        const isEditing = editingSection === section && workingDraft !== null;
        return (
          <section key={section} className={`mt-6 ${section === "medications" ? "border-t border-border pt-6" : ""}`} aria-labelledby={`${section}-heading`}>
            <div className="flex items-center justify-between gap-3">
              <h2 id={`${section}-heading`} className="scroll-mt-6 text-lg font-semibold text-text-primary">{label}</h2>
              {!isEditing && <Button type="button" variant="ghost" className="min-h-11 text-primary" onClick={() => beginSection(section)}>
                <Pencil aria-hidden="true" className="size-4" /> Edit <span className="sr-only">{label.toLowerCase()}</span>
              </Button>}
            </div>
            {isEditing ? (
              <>
                <Button type="button" variant="outline" className="mt-2 min-h-11 rounded-xl text-primary" onClick={() => setFilterOpen(true)}>
                  Documents {selectedDocumentId ? "· One selected" : "· All"}
                </Button>
                <ul className="mt-3 flex flex-col gap-2">
                  {section === "diagnoses" ? editDiagnoses.map(diagnosisCard) : editMedications.map(medicationCard)}
                </ul>
                {selectedDocumentId && <p className="mt-2 text-sm text-text-secondary">Showing this document only while editing. Saving keeps all included items.</p>}
                <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-xl text-primary"
                  onClick={section === "diagnoses" ? startNewDiagnosis : startNewMedication}>
                  Add {section === "diagnoses" ? "diagnosis" : "medication"}
                </Button>
                <div className="mt-4 flex gap-2">
                  <Button type="button" className="min-h-11 rounded-xl" onClick={saveSection}>Save changes</Button>
                  <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={cancelSection}>Cancel</Button>
                </div>
              </>
            ) : (
              <>
                {text ? <ul className="mt-2 space-y-2 break-words text-base leading-relaxed text-text-primary">
                  {text.split("\n").map((line, index) => <li key={index} className="break-words pl-5 -indent-5 [overflow-wrap:anywhere]">{line}</li>)}
                </ul>
                  : <p className="mt-2 text-sm text-text-secondary">No {section} included. Check the original documents or use Edit.</p>}
              </>
            )}
          </section>
        );
      })}
      <section className="mt-6 min-h-36 border-t border-border pt-6" aria-label="Review and copy actions">
        {approved ? (
          <>
            <p role="status" className="text-sm font-semibold text-success-text">Approved · Ready to copy</p>
            <div className="mt-3 flex flex-col gap-2">
              {approved.diagnosesText && <Button type="button" className="min-h-11 w-full rounded-xl" disabled={copying !== null || editingSection !== null}
                onClick={() => copy("diagnoses", approved.diagnosesText)}>Copy diagnoses</Button>}
              {approved.medicationsText && <Button type="button" className="min-h-11 w-full rounded-xl" disabled={copying !== null || editingSection !== null}
                onClick={() => copy("medications", approved.medicationsText)}>Copy medications</Button>}
              <Button type="button" variant="outline" className="min-h-11 w-full rounded-xl text-primary" disabled={copying !== null || editingSection !== null}
                onClick={() => copy("all", approved.combinedText)}>Copy all</Button>
            </div>
            <p role="status" className={`mt-2 min-h-5 text-sm ${copyError ? "text-danger-text" : "text-success-text"}`}>
              {copyError ? `Could not copy ${copyError}. Select the preview text above to copy manually, or try again.` : copied ? `${copied === "all" ? "All information" : copied === "diagnoses" ? "Diagnoses" : "Medications"} copied.` : ""}
            </p>
          </>
        ) : (
          <>
            <label className="flex cursor-pointer items-start gap-3 text-sm leading-snug text-text-primary">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary"
                checked={Boolean(activeKey && clinical?.groupConfirmed[activeKey])} disabled={!finalText?.combinedText || editingSection !== null}
                onChange={(event) => { if (activeKey) setGroupConfirmed(activeKey, event.target.checked); }} />
              <span>I reviewed all included diagnoses and medications for this patient against the original documents.</span>
            </label>
            <Button type="button" className="mt-3 min-h-12 w-full rounded-xl" disabled={!activeKey || !clinical?.groupConfirmed[activeKey] || !finalText?.combinedText || editingSection !== null}
              onClick={() => { if (activeKey) approveGroup(activeKey); }}>Approve reviewed information</Button>
          </>
        )}
      </section>
              </>
            )}
          </div>}
        </section>;
      })}

      <div className="mt-8 flex flex-col items-start gap-3 border-t border-border pt-5">
        <Button type="button" variant="ghost" className="min-h-11 text-primary" onClick={onBackToDocuments}>
          <ArrowLeft aria-hidden="true" className="size-4" /> Back to documents
        </Button>
        <Dialog open={finishOpen} onOpenChange={setFinishOpen}>
          <DialogTrigger render={<Button type="button" variant="outline" className="min-h-11 rounded-xl" />}>Finish session</DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl">
            <DialogHeader><DialogTitle className="pr-11 text-lg">Finish session?</DialogTitle></DialogHeader>
            <p className="text-base leading-relaxed">This clears the current temporary session, including unfinished reviews and approvals. Text already copied to the clipboard is not cleared automatically.</p>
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
      <h1 className="mt-4 text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary">
        Review and copy
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Check the text below before copying it.
      </p>
      <p className="mt-2 text-sm text-text-secondary" aria-live="polite">
        {count} {count === 1 ? "document" : "documents"}
      </p>
    </header>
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

function DocumentRow({ doc, otherPatient = false, selected, onSelect, onView }: {
  doc: DocumentSummary;
  /** Its patient name differs from the main patient's: marked red. */
  otherPatient?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onView: (button: HTMLButtonElement) => void;
}) {
  return (
    <li className={`min-w-0 rounded-xl border p-2 ${otherPatient ? "border-danger-text/40 bg-danger-background" : "border-border bg-surface"}`}>
      <div className="flex min-w-0 items-center gap-1">
        {onSelect ? <Button type="button" variant="ghost" aria-pressed={selected} onClick={onSelect}
          className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 px-2 py-2 text-left whitespace-normal"
          aria-label={`Show items from ${doc.name}`}>
          <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 break-words text-sm [overflow-wrap:anywhere]">{doc.name}</span>
          {selected && <span className="text-xs text-primary">Selected</span>}
        </Button> : <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 py-2">
          <FileText aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-medium leading-snug text-text-primary [overflow-wrap:anywhere]" title={doc.name}>{doc.name}</span>
            <span className="mt-1 block text-xs text-text-secondary">
              {documentStatusLabel(doc.status)}
              {typeof doc.pageCount === "number" ? ` · ${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"}` : ""}
            </span>
            {otherPatient && <span className="mt-1 block text-xs font-semibold text-danger-text">Different patient name</span>}
          </span>
        </div>
        }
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
