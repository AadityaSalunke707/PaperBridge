"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
      <dt className="text-xs font-medium text-text-secondary">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">{value(text)}</dd>
    </div>
  );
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
      <p className="break-words text-xs leading-relaxed text-text-secondary">
        {source.documentName ? `Source: ${source.documentName}` : origin === "manual" ? "Source: Manual entry" : "Source: Not identified"}
        {source.documentDate ? ` · ${source.documentDate}` : ""}
        {source.page ? ` · page ${source.page}` : ""}
      </p>
      {doc && (
        <Button type="button" variant="outline" className="mt-2 min-h-10 rounded-lg text-primary" onClick={() => onView(doc)} aria-label={`View source ${doc.name}`}>
          View source
        </Button>
      )}
    </div>
  );
}

function StatusBadge({ label }: { label: string }) {
  return <span className="inline-flex max-w-full rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-text-secondary break-words">{label}</span>;
}

export function DiagnosisCard({
  item, documents, onViewSource, onEdit, onToggle,
}: {
  item: DiagnosisDraft;
  documents: DocumentSummary[];
  onViewSource: (doc: DocumentSummary) => void;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const status = item.status
    ? item.status === "other" ? item.statusText.trim() || "Other" : diagnosisStatuses[item.status]
    : item.statusText;
  return (
    <li id={item.id} className="min-w-0 scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <p className="break-words text-base font-semibold text-text-primary">{value(item.name)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {status && <StatusBadge label={status} />}
        {item.origin === "manual" && <StatusBadge label="Manual entry" />}
        {item.manualFields.some((field) => field !== "included") && item.origin === "extracted" && <StatusBadge label="Edited" />}
        {!item.included && <StatusBadge label="Excluded" />}
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Detail label="Diagnosis" text={item.name} />
        <Detail label="Date diagnosed" text={item.dateDiagnosed} />
        <Detail label="Diagnosis status" text={status} />
        <Detail label="Severity" text={item.severity} />
        <Detail label="ICD code" text={item.icdCode} />
      </dl>
      {item.original && item.manualFields.includes("name") && (
        <p className="mt-3 break-words rounded-xl bg-surface-subtle p-3 text-sm text-text-secondary">
          Original extracted diagnosis: {item.original.description}
        </p>
      )}
      <Source source={item.source} origin={item.origin} documents={documents} onView={onViewSource} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 rounded-lg text-primary" onClick={onEdit} aria-label={`Edit diagnosis ${value(item.name)}`}>
          <Pencil aria-hidden="true" className="size-4" /> Edit
        </Button>
        <Button type="button" variant="ghost" className="min-h-11 rounded-lg text-primary" onClick={onToggle} aria-label={`${item.included ? "Exclude" : "Restore"} diagnosis ${value(item.name)}`}>
          {item.included ? "Exclude" : "Restore"}
        </Button>
      </div>
    </li>
  );
}

export function MedicationCard({
  item, documents, onViewSource, onEdit, onToggle,
}: {
  item: MedicationDraft;
  documents: DocumentSummary[];
  onViewSource: (doc: DocumentSummary) => void;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const status = item.status
    ? item.status === "other" ? item.statusText.trim() || "Other" : medicationStatuses[item.status]
    : item.statusText;
  return (
    <li id={item.id} className="min-w-0 scroll-mt-4 rounded-2xl border border-border bg-surface p-4">
      <p className="break-words text-base font-semibold text-text-primary">{value(item.ingredient || item.product)}</p>
      {item.product && item.ingredient && <p className="mt-1 break-words text-sm text-text-secondary">{item.product}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {status && <StatusBadge label={status} />}
        {item.origin === "manual" && <StatusBadge label="Manual entry" />}
        {item.manualFields.some((field) => field !== "included") && item.origin === "extracted" && <StatusBadge label="Edited" />}
        {!item.included && <StatusBadge label="Excluded" />}
      </div>
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Detail label="Active ingredient (Wirkstoff)" text={item.ingredient} />
        <Detail label="Product name" text={item.product} />
        <Detail label="Strength" text={item.strength} />
        <Detail label="Dose per administration" text={item.dose} />
        <Detail label="Route / how taken" text={item.route} />
        <Detail label="Form" text={item.form} />
        <Detail label="Frequency & timing" text={item.frequency} />
        <Detail label="Medication status" text={status} />
        <Detail label="Special instructions" text={item.specialInstructions} />
      </dl>
      {item.sourceWording && (
        <div className="mt-4 rounded-xl bg-surface-subtle p-3">
          <p className="text-xs font-medium text-text-secondary">Original medication wording</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">{item.sourceWording}</p>
          {item.extractedMgMatch && (
            <p className="mt-2 break-words text-xs leading-relaxed text-text-secondary">
              Extracted mg match: {item.extractedMgMatch}. The extraction cannot reliably tell strength from administered dose; check the source before entering either field.
            </p>
          )}
        </div>
      )}
      <Source source={item.source} origin={item.origin} documents={documents} onView={onViewSource} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 rounded-lg text-primary" onClick={onEdit} aria-label={`Edit medication ${value(item.ingredient || item.product)}`}>
          <Pencil aria-hidden="true" className="size-4" /> Edit
        </Button>
        <Button type="button" variant="ghost" className="min-h-11 rounded-lg text-primary" onClick={onToggle} aria-label={`${item.included ? "Exclude" : "Restore"} medication ${value(item.ingredient || item.product)}`}>
          {item.included ? "Exclude" : "Restore"}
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
  item, onSave, onClose,
}: {
  item: DiagnosisDraft;
  onSave: (item: DiagnosisDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const [invalid, setInvalid] = useState(false);
  const update = <K extends keyof DiagnosisFields>(field: K, text: DiagnosisFields[K]) =>
    setDraft((prev) => ({ ...prev, [field]: text }));
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl sm:max-w-md">
        <DialogHeader><DialogTitle>Edit diagnosis</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => {
          e.preventDefault();
          if (!draft.name.trim()) { setInvalid(true); return; }
          onSave(draft);
        }}>
          <InputField label="Diagnosis" text={draft.name} onChange={(text) => update("name", text)} placeholder="Enter diagnosis" multiline />
          {invalid && <p role="alert" className="text-sm text-danger-text">Enter a diagnosis before saving.</p>}
          <InputField label="Date diagnosed" text={draft.dateDiagnosed} onChange={(text) => update("dateDiagnosed", text)} placeholder="As written, e.g. 2024 or approx. May 2024" />
          <StatusField label="Diagnosis status" status={draft.status} text={draft.statusText} options={diagnosisStatuses} onStatus={(next) => update("status", next)} onText={(text) => update("statusText", text)} />
          <InputField label="Severity" text={draft.severity} onChange={(text) => update("severity", text)} />
          <InputField label="ICD code" text={draft.icdCode} onChange={(text) => update("icdCode", text)} />
          <div className="flex gap-2">
            <Button type="submit" className="min-h-12 flex-1 rounded-xl">Save changes</Button>
            <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function MedicationEditor({
  item, onSave, onClose,
}: {
  item: MedicationDraft;
  onSave: (item: MedicationDraft) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const [invalid, setInvalid] = useState(false);
  const update = <K extends keyof MedicationFields>(field: K, text: MedicationFields[K]) =>
    setDraft((prev) => ({ ...prev, [field]: text }));
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl sm:max-w-md">
        <DialogHeader><DialogTitle>Edit medication</DialogTitle></DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(e) => {
          e.preventDefault();
          if (!draft.ingredient.trim() && !draft.product.trim()) { setInvalid(true); return; }
          onSave(draft);
        }}>
          <InputField label="Active ingredient (Wirkstoff)" text={draft.ingredient} onChange={(text) => update("ingredient", text)} />
          <InputField label="Product name" text={draft.product} onChange={(text) => update("product", text)} />
          {invalid && <p role="alert" className="text-sm text-danger-text">Enter an ingredient or product name before saving.</p>}
          <InputField label="Strength" text={draft.strength} onChange={(text) => update("strength", text)} placeholder="Amount and basis as stated" />
          <InputField label="Dose per administration" text={draft.dose} onChange={(text) => update("dose", text)} placeholder="Amount and unit as stated" />
          <InputField label="Route / how taken" text={draft.route} onChange={(text) => update("route", text)} />
          <InputField label="Form" text={draft.form} onChange={(text) => update("form", text)} />
          <InputField label="Frequency & timing" text={draft.frequency} onChange={(text) => update("frequency", text)} multiline />
          <StatusField label="Medication status" status={draft.status} text={draft.statusText} options={medicationStatuses} onStatus={(next) => update("status", next)} onText={(text) => update("statusText", text)} />
          <InputField label="Special instructions" text={draft.specialInstructions} onChange={(text) => update("specialInstructions", text)} multiline />
          {draft.sourceWording && (
            <div className="rounded-xl bg-surface-subtle p-3 text-sm leading-relaxed text-text-secondary break-words">
              <p>Original wording: {draft.sourceWording}</p>
              {draft.extractedMgMatch && <p className="mt-2">Unclassified mg match: {draft.extractedMgMatch}. Check whether it is strength or dose.</p>}
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" className="min-h-12 flex-1 rounded-xl">Save changes</Button>
            <Button type="button" variant="outline" className="min-h-12 flex-1 rounded-xl" onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
