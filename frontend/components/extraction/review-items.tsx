"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, Pencil, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { DocumentSummary } from "@/lib/extraction-results";
import {
  type DiagnosisDraft,
  type DiagnosisFields,
  type DiagnosisStatus,
  type MedicationDraft,
  type MedicationFields,
  type MedicationStatus,
  sourceDocument,
} from "@/lib/review-draft";

const diagnosisStatuses: Record<Exclude<DiagnosisStatus, "">, string> = {
  confirmed: "Confirmed",
  suspected: "Suspected",
  historical: "Historical / resolved",
  "ruled-out": "Ruled out / negated",
  other: "Other",
};
const medicationStatuses: Record<Exclude<MedicationStatus, "">, string> = {
  current: "Listed as current",
  discontinued: "Discontinued",
  "on-hold": "On hold",
  other: "Other",
};

const diagnosisFields: (keyof DiagnosisFields)[] = [
  "name", "dateDiagnosed", "status", "statusText", "severity", "icdCode",
];
const medicationFields: (keyof MedicationFields)[] = [
  "ingredient", "product", "strength", "dose", "route", "form",
  "frequency", "status", "statusText", "specialInstructions",
];
export { diagnosisFields, medicationFields };

function value(text: string) {
  return text.trim() || "Not identified";
}

function Detail({ label, text }: { label: string; text: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm font-medium text-text-secondary">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-base leading-relaxed text-text-primary">{value(text)}</dd>
    </div>
  );
}

function sourceLabel(source: DiagnosisDraft["source"], origin: "manual" | "extracted", documents: DocumentSummary[]) {
  const doc = sourceDocument(source, documents);
  const index = doc ? documents.findIndex((entry) => entry.id === doc.id) : -1;
  return [
    origin === "manual"
      ? index >= 0 ? `Manual entry · Document ${index + 1}` : "Manual entry"
      : index >= 0 ? `Document ${index + 1}` : "Source not identified",
    source.documentDate,
    source.page ? `Page ${source.page}` : undefined,
  ].filter(Boolean).join(" · ");
}

function Source({
  source,
  origin,
  documents,
  onView,
}: {
  source: DiagnosisDraft["source"];
  origin: "manual" | "extracted";
  documents: DocumentSummary[];
  onView: (doc: DocumentSummary) => void;
}) {
  const doc = sourceDocument(source, documents);
  return (
    <div className="mt-4 border-t border-border pt-3">
      <p className="break-words text-sm leading-relaxed text-text-secondary" title={source.documentName}>
        {sourceLabel(source, origin, documents)}
      </p>
      {doc && (
        <Button type="button" variant="outline" className="mt-2 min-h-11 rounded-lg text-primary" onClick={() => onView(doc)} aria-label={`View original ${doc.name}`}>
          View original
        </Button>
      )}
    </div>
  );
}

function StatusBadge({ label }: { label: string }) {
  return <span className="inline-flex max-w-full rounded-full border border-border px-2 py-0.5 text-sm font-medium text-text-secondary break-words">{label}</span>;
}

export function DiagnosisCard({
  item, documents, expanded, onExpand, onViewSource, onEdit, onToggle,
}: {
  item: DiagnosisDraft;
  documents: DocumentSummary[];
  expanded: boolean;
  onExpand: () => void;
  onViewSource: (doc: DocumentSummary) => void;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const status = item.status
    ? item.status === "other" ? item.statusText.trim() || "Other" : diagnosisStatuses[item.status]
    : item.statusText.trim();
  const originalStatus = item.status && item.statusText.trim() && item.status !== "other" ? item.statusText.trim() : "";
  const originalWording = item.original?.description;
  const missing = [
    !item.dateDiagnosed.trim() && "Date",
    !item.severity.trim() && "severity",
    !item.icdCode.trim() && "ICD code",
  ].filter((field): field is string => Boolean(field));
  return (
    <li id={item.id} className="min-w-0 scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold leading-snug text-text-primary">{value(item.name)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {status && <StatusBadge label={status} />}
            {originalStatus && <span className="break-words text-sm text-text-secondary">Original status: {originalStatus}</span>}
            {!item.included && <StatusBadge label="Excluded" />}
            {item.manualFields.some((field) => field !== "included") && item.origin === "extracted" && <span className="text-sm text-text-secondary">Edited</span>}
          </div>
          <p className="mt-1 break-words text-sm text-text-secondary">{sourceLabel(item.source, item.origin, documents)}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-primary" onClick={onEdit} aria-label={`Edit diagnosis ${value(item.name)}`}>
          <Pencil aria-hidden="true" className="size-5" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-primary" onClick={onExpand} aria-expanded={expanded} aria-controls={`${item.id}-details`} aria-label={`${expanded ? "Collapse" : "Expand"} diagnosis ${value(item.name)}`}>
          <ChevronDown aria-hidden="true" className={`size-5 ${expanded ? "rotate-180" : ""}`} />
        </Button>
      </div>
      {originalWording && originalWording !== item.name && (
        <p className="mt-2 break-words text-sm text-text-secondary">Original wording: {originalWording}</p>
      )}
      <div id={`${item.id}-details`} hidden={!expanded} className="mt-4 border-t border-border pt-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Detail label="Diagnosis status" text={status} />
          {originalStatus && <Detail label="Original status wording" text={originalStatus} />}
          <Detail label="Date diagnosed" text={item.dateDiagnosed} />
          <Detail label="Severity" text={item.severity} />
          <Detail label="ICD code" text={item.icdCode} />
        </dl>
        {missing.length > 0 && <p className="mt-3 text-sm text-text-secondary">{missing.join(", ")} not identified.</p>}
        {originalWording && <p className="mt-3 break-words text-sm text-text-secondary">Full extracted wording: {originalWording}</p>}
        <Source source={item.source} origin={item.origin} documents={documents} onView={onViewSource} />
        <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-lg whitespace-normal text-primary" onClick={onToggle} aria-label={`${item.included ? "Exclude" : "Undo exclusion of"} diagnosis ${value(item.name)}`}>
          {item.included ? "Exclude from output" : "Undo exclusion"}
        </Button>
      </div>
    </li>
  );
}

export function MedicationCard({
  item, documents, expanded, onExpand, onViewSource, onEdit, onToggle,
}: {
  item: MedicationDraft;
  documents: DocumentSummary[];
  expanded: boolean;
  onExpand: () => void;
  onViewSource: (doc: DocumentSummary) => void;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const status = item.status
    ? item.status === "other" ? item.statusText.trim() || "Other" : medicationStatuses[item.status]
    : item.statusText.trim();
  const originalStatus = item.status && item.statusText.trim() && item.status !== "other" ? item.statusText.trim() : "";
  return (
    <li id={item.id} className="min-w-0 scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold leading-snug text-text-primary">{value(item.ingredient || item.product || item.sourceWording)}</p>
          {item.product && item.ingredient && <p className="mt-1 break-words text-sm text-text-secondary">{item.product}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {status && <StatusBadge label={status} />}
            {originalStatus && <span className="break-words text-sm text-text-secondary">Original status: {originalStatus}</span>}
            {!item.included && <StatusBadge label="Excluded" />}
            {item.manualFields.some((field) => field !== "included") && item.origin === "extracted" && <span className="text-sm text-text-secondary">Edited</span>}
          </div>
          <p className="mt-1 break-words text-sm text-text-secondary">{sourceLabel(item.source, item.origin, documents)}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-primary" onClick={onEdit} aria-label={`Edit medication ${value(item.ingredient || item.product || item.sourceWording)}`}>
          <Pencil aria-hidden="true" className="size-5" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-primary" onClick={onExpand} aria-expanded={expanded} aria-controls={`${item.id}-details`} aria-label={`${expanded ? "Collapse" : "Expand"} medication ${value(item.ingredient || item.product || item.sourceWording)}`}>
          <ChevronDown aria-hidden="true" className={`size-5 ${expanded ? "rotate-180" : ""}`} />
        </Button>
      </div>
      <div className="mt-2 space-y-1 text-sm leading-relaxed text-text-primary">
        {item.ingredient && item.product && <p className="break-words">Active ingredient: {item.ingredient}</p>}
        {item.strength && <p className="break-words">Strength: {item.strength}</p>}
        {item.dose && <p className="break-words">Dose: {item.dose}</p>}
        {item.frequency && <p className="whitespace-pre-wrap break-words">Frequency: {item.frequency}</p>}
        {item.specialInstructions && <p className="whitespace-pre-wrap break-words">Instructions: {item.specialInstructions}</p>}
      </div>
      {item.sourceWording && (
        <div className="mt-2 text-sm leading-relaxed text-text-secondary">
          <p className="whitespace-pre-wrap break-words">Source wording: {item.sourceWording}</p>
          {item.extractedMgMatch && (
            <p className="mt-1 break-words text-warning-text">
              Extracted mg match: {item.extractedMgMatch}. The extraction cannot reliably tell strength from administered dose; check the source before entering either field.
            </p>
          )}
        </div>
      )}
      <div id={`${item.id}-details`} hidden={!expanded} className="mt-4 border-t border-border pt-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Detail label="Active ingredient (Wirkstoff)" text={item.ingredient} />
          <Detail label="Product name" text={item.product} />
          <Detail label="Strength" text={item.strength} />
          <Detail label="Dose per administration" text={item.dose} />
          <Detail label="Route / how taken" text={item.route} />
          <Detail label="Form" text={item.form} />
          <Detail label="Frequency & timing" text={item.frequency} />
          <Detail label="Medication status" text={status} />
          {originalStatus && <Detail label="Original status wording" text={originalStatus} />}
          <Detail label="Special instructions" text={item.specialInstructions} />
        </dl>
        {item.sourceWording && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-text-secondary">Full extracted wording: {item.sourceWording}</p>}
        <Source source={item.source} origin={item.origin} documents={documents} onView={onViewSource} />
        <Button type="button" variant="outline" className="mt-3 min-h-11 rounded-lg whitespace-normal text-primary" onClick={onToggle} aria-label={`${item.included ? "Exclude" : "Undo exclusion of"} medication ${value(item.ingredient || item.product || item.sourceWording)}`}>
          {item.included ? "Exclude from output" : "Undo exclusion"}
        </Button>
      </div>
    </li>
  );
}

function InputField({
  label, text, onChange, placeholder, multiline = false,
}: {
  label: string;
  text: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const classes = "mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-base text-text-primary placeholder:text-text-muted";
  return (
    <label className="block text-sm font-medium text-text-primary">
      {label}
      {multiline
        ? <textarea className={`${classes} min-h-24`} rows={3} value={text} placeholder={placeholder ?? "Enter if known"} onChange={(e) => onChange(e.target.value)} />
        : <input type="text" className={classes} value={text} placeholder={placeholder ?? "Enter if known"} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

function StatusField<T extends string>({
  label, status, text, options, onStatus, onText,
}: {
  label: string;
  status: T;
  text: string;
  options: Record<Exclude<T, "">, string>;
  onStatus: (next: T) => void;
  onText: (next: string) => void;
}) {
  return (
    <>
      <label className="block text-sm font-medium text-text-primary">
        {label}
        <select className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-base text-text-primary" value={status} onChange={(e) => onStatus(e.target.value as T)}>
          <option value="">Not identified</option>
          {Object.entries(options).map(([key, name]) => <option key={key} value={key}>{name as string}</option>)}
        </select>
      </label>
      {(status === "other" || (!status && !!text)) && (
        <InputField label="Original status wording" text={text} onChange={onText} />
      )}
    </>
  );
}

export function DiagnosisEditor({
  item, isNew, onSave, onClose,
}: {
  item: DiagnosisDraft;
  isNew: boolean;
  onSave: (item: DiagnosisDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const [invalid, setInvalid] = useState(false);
  const update = <K extends keyof DiagnosisFields>(field: K, text: DiagnosisFields[K]) =>
    setDraft((prev) => ({ ...prev, [field]: text }));
  return (
    <ReviewEditorShell
      title={isNew ? "Add diagnosis" : "Edit diagnosis"}
      submitLabel={isNew ? "Add diagnosis" : "Save changes"}
      formId="diagnosis-editor-form"
      dirty={diagnosisFields.some((field) => item[field] !== draft[field])}
      onClose={onClose}
      onSubmit={(e) => {
          e.preventDefault();
          if (!draft.name.trim()) { setInvalid(true); return; }
          onSave(draft);
      }}
    >
      <InputField label="Diagnosis" text={draft.name} onChange={(text) => { update("name", text); setInvalid(false); }} placeholder="Enter diagnosis" multiline />
      {invalid && <p role="alert" className="text-sm text-danger-text">Enter a diagnosis before saving.</p>}
      <InputField label="Date diagnosed" text={draft.dateDiagnosed} onChange={(text) => update("dateDiagnosed", text)} placeholder="As written, e.g. 2024 or approx. May 2024" />
      <StatusField label="Diagnosis status" status={draft.status} text={draft.statusText} options={diagnosisStatuses} onStatus={(next) => update("status", next)} onText={(text) => update("statusText", text)} />
      <InputField label="Severity" text={draft.severity} onChange={(text) => update("severity", text)} />
      <InputField label="ICD code" text={draft.icdCode} onChange={(text) => update("icdCode", text)} />
    </ReviewEditorShell>
  );
}

export function MedicationEditor({
  item, isNew, onSave, onClose,
}: {
  item: MedicationDraft;
  isNew: boolean;
  onSave: (item: MedicationDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const [invalid, setInvalid] = useState(false);
  const update = <K extends keyof MedicationFields>(field: K, text: MedicationFields[K]) =>
    setDraft((prev) => ({ ...prev, [field]: text }));
  return (
    <ReviewEditorShell
      title={isNew ? "Add medication" : "Edit medication"}
      submitLabel={isNew ? "Add medication" : "Save changes"}
      formId="medication-editor-form"
      dirty={medicationFields.some((field) => item[field] !== draft[field])}
      onClose={onClose}
      onSubmit={(e) => {
          e.preventDefault();
          if (!draft.ingredient.trim() && !draft.product.trim()) { setInvalid(true); return; }
          onSave(draft);
      }}
    >
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-base font-semibold text-text-primary">Medication</legend>
        <InputField label="Active ingredient (Wirkstoff)" text={draft.ingredient} onChange={(text) => { update("ingredient", text); setInvalid(false); }} />
        <InputField label="Product name" text={draft.product} onChange={(text) => { update("product", text); setInvalid(false); }} />
        {invalid && <p role="alert" className="text-sm text-danger-text">Enter an ingredient or product name before saving.</p>}
      </fieldset>
      <fieldset className="flex flex-col gap-4 border-t border-border pt-4">
        <legend className="text-base font-semibold text-text-primary">Dose and administration</legend>
        <InputField label="Strength" text={draft.strength} onChange={(text) => update("strength", text)} placeholder="e.g. 10 mg per tablet, if stated" />
        <InputField label="Dose per administration" text={draft.dose} onChange={(text) => update("dose", text)} placeholder="e.g. 1/2 tablet, if stated" />
        <InputField label="Route / how taken" text={draft.route} onChange={(text) => update("route", text)} />
        <InputField label="Form" text={draft.form} onChange={(text) => update("form", text)} />
        <InputField label="Frequency & timing" text={draft.frequency} onChange={(text) => update("frequency", text)} multiline />
      </fieldset>
      <fieldset className="flex flex-col gap-4 border-t border-border pt-4">
        <legend className="text-base font-semibold text-text-primary">Additional information</legend>
        <StatusField label="Medication status" status={draft.status} text={draft.statusText} options={medicationStatuses} onStatus={(next) => update("status", next)} onText={(text) => update("statusText", text)} />
        <InputField label="Special instructions" text={draft.specialInstructions} onChange={(text) => update("specialInstructions", text)} multiline />
      </fieldset>
      {draft.sourceWording && (
        <div className="rounded-xl bg-surface-subtle p-3 text-sm leading-relaxed text-text-secondary break-words">
          <p>Original wording: {draft.sourceWording}</p>
          {draft.extractedMgMatch && <p className="mt-2">Unclassified mg match: {draft.extractedMgMatch}. Check whether it is strength or dose.</p>}
        </div>
      )}
    </ReviewEditorShell>
  );
}

/** One scroll region only: modal locks the background; header/actions remain reachable. */
function ReviewEditorShell({
  title, submitLabel, formId, dirty, onClose, onSubmit, children,
}: {
  title: string;
  submitLabel: string;
  formId: string;
  dirty: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On mobile keyboards, Safari's layout viewport may stay taller than
    // the visible area. Constrain the sheet to the actual visual viewport.
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      popupRef.current?.style.setProperty("--review-height", `${viewport.height}px`);
      popupRef.current?.style.setProperty("--review-top", `${viewport.offsetTop}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <DialogContent
        ref={popupRef}
        showCloseButton={false}
        initialFocus={headingRef}
        className="top-[var(--review-top,0px)] left-0 flex h-[var(--review-height,100dvh)] max-h-[var(--review-height,100dvh)] w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 sm:top-1/2 sm:left-1/2 sm:h-[min(90dvh,48rem)] sm:max-h-[90dvh] sm:w-[min(32rem,calc(100vw-2rem))] sm:max-w-none sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b border-border bg-surface px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
          <DialogTitle ref={headingRef} tabIndex={-1} className="text-lg font-semibold leading-snug text-text-primary">{title}</DialogTitle>
          <DialogClose render={<Button type="button" variant="ghost" size="icon" className="size-12 shrink-0 rounded-xl" aria-label={`Close ${title.toLowerCase()}`} />}>
            <X aria-hidden="true" className="size-5" />
          </DialogClose>
        </DialogHeader>
        <form id={formId} onSubmit={onSubmit} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface px-5 py-4">
          <div className="flex flex-col gap-5">{children}</div>
        </form>
        <div className="shrink-0 border-t border-border bg-surface px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {confirmDiscard ? (
            <div role="alert">
              <p className="text-sm font-medium text-text-primary">Discard unsaved changes?</p>
              <div className="mt-2 flex gap-2">
                <Button type="button" className="min-h-12 min-w-0 flex-1 rounded-xl" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
                <Button type="button" variant="outline" className="min-h-12 min-w-0 flex-1 rounded-xl" onClick={onClose}>Discard changes</Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button type="submit" form={formId} className="min-h-12 min-w-0 flex-1 rounded-xl">{submitLabel}</Button>
              <Button type="button" variant="outline" className="min-h-12 min-w-0 flex-1 rounded-xl" onClick={requestClose}>Cancel</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
