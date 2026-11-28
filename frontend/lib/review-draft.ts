import type {
  DiagnosisItem,
  DocumentSummary,
  ExtractionResultsView,
  MedicationItem,
} from "@/lib/extraction-results";

export type SourceReference = {
  documentId?: string;
  documentName?: string;
  documentDate?: string;
  page?: number;
  /** Group selected when a clinician manually added this entry. */
  patientGroupKey?: string;
};

export type DiagnosisStatus = "" | "confirmed" | "suspected" | "historical" | "ruled-out" | "other";
export type MedicationStatus = "" | "current" | "discontinued" | "on-hold" | "other";

export type DiagnosisFields = {
  name: string;
  dateDiagnosed: string;
  status: DiagnosisStatus;
  statusText: string;
  severity: string;
  icdCode: string;
};

export type MedicationFields = {
  ingredient: string;
  product: string;
  dose: string;
  route: string;
  form: string;
  frequency: string;
  status: MedicationStatus;
  statusText: string;
  specialInstructions: string;
};

type ReviewEntry<Fields, Original> = Fields & {
  id: string;
  source: SourceReference;
  /** Original normalized extraction entry, never modified by editing. */
  original: Original | null;
  /** A newly added item has no extraction provenance. */
  origin: "extracted" | "manual";
  included: boolean;
  manualFields: string[];
};

export type DiagnosisDraft = ReviewEntry<DiagnosisFields, DiagnosisItem>;
export type MedicationDraft = ReviewEntry<MedicationFields, MedicationItem> & {
  /** Full medication statement, untouched even when individual fields change. */
  sourceWording: string;
};
export type ReviewDraft = {
  diagnoses: DiagnosisDraft[];
  medications: MedicationDraft[];
};

/** A patient summary only includes explicitly assigned documents and manual entries. */
export function draftForPatientGroup(draft: ReviewDraft, groupKey: string, documentIds: readonly string[]): ReviewDraft {
  const ids = new Set(documentIds);
  const belongs = (item: DiagnosisDraft | MedicationDraft) =>
    item.origin === "manual"
      ? item.source.patientGroupKey === groupKey &&
        (!item.source.documentId || ids.has(item.source.documentId))
      : Boolean(item.source.documentId && ids.has(item.source.documentId));
  return {
    diagnoses: draft.diagnoses.filter(belongs),
    medications: draft.medications.filter(belongs),
  };
}

export function toReviewDraft(view: ExtractionResultsView): ReviewDraft {
  return {
    diagnoses: view.diagnoses.map((item) => ({
      id: item.id,
      name: item.description ?? "",
      dateDiagnosed: item.diagnosedAt ?? "",
      status: "",
      statusText: item.status ?? "",
      severity: item.severity ?? "",
      icdCode: item.icdCode ?? "",
      source: sourceOf(item),
      original: item,
      origin: "extracted",
      included: true,
      manualFields: [],
    })),
    medications: view.medications.map((item) => ({
      id: item.id,
      ingredient: item.substance ?? "",
      product: "",
      dose: [item.dosage, item.dosageUnit].filter(Boolean).join(" "),
      route: item.administration ?? "",
      form: "",
      frequency:
        [item.frequency, item.timing].filter(Boolean).join("; ") ||
        item.schedule ||
        "",
      status: "",
      statusText: item.status ?? "",
      specialInstructions: item.specialInstructions ?? "",
      sourceWording: item.text ?? "",
      source: sourceOf(item),
      original: item,
      origin: "extracted",
      included: true,
      manualFields: [],
    })),
  };
}

function sourceOf(item: DiagnosisItem | MedicationItem): SourceReference {
  return {
    documentId: item.sourceDocumentId,
    documentName: item.sourceName,
    documentDate: item.sourceDate,
    page: item.page,
  };
}

export function newDiagnosis(id: string): DiagnosisDraft {
  return {
    id, name: "", dateDiagnosed: "", status: "", statusText: "",
    severity: "", icdCode: "", source: {}, original: null,
    origin: "manual", included: true, manualFields: [],
  };
}

export function newMedication(id: string): MedicationDraft {
  return {
    id, ingredient: "", product: "", dose: "",
    route: "", form: "", frequency: "", status: "", statusText: "",
    specialInstructions: "", sourceWording: "", source: {},
    original: null, origin: "manual", included: true, manualFields: [],
  };
}

/** Merge edits without ever changing source or original extraction values. */
export function saveFields<T extends DiagnosisDraft | MedicationDraft>(
  previous: T,
  edited: T,
  fields: readonly (keyof DiagnosisFields | keyof MedicationFields)[],
): T {
  const changed = fields.filter((field) =>
    // Keys are constrained to one of the editable field sets at each call site.
    (previous as unknown as Record<string, unknown>)[field] !==
    (edited as unknown as Record<string, unknown>)[field],
  );
  return {
    ...previous,
    ...Object.fromEntries(fields.map((field) => [field, (edited as unknown as Record<string, unknown>)[field]])),
    manualFields: [...new Set([...previous.manualFields, ...changed])],
  };
}

export function sourceDocument(source: SourceReference, documents: DocumentSummary[]) {
  return source.documentId ? documents.find((doc) => doc.id === source.documentId) : undefined;
}

export function toggleIncluded<T extends DiagnosisDraft | MedicationDraft>(item: T): T {
  return {
    ...item,
    included: !item.included,
    manualFields: [...new Set([...item.manualFields, "included"])],
  };
}

/**
 * Unticks the included items that came from the given documents (for
 * example the pages of a different patient). Returns the ids it changed so
 * the choice can be undone. This is not a doctor edit, so `manualFields` is
 * left alone. Manual items without a source document are never touched.
 */
export function excludeDocumentItems(
  draft: ReviewDraft,
  documentIds: readonly string[],
): { draft: ReviewDraft; changedIds: string[] } {
  const out = new Set(documentIds);
  const changedIds: string[] = [];
  const leaveOut = <T extends DiagnosisDraft | MedicationDraft>(item: T): T => {
    if (!item.included || !item.source.documentId || !out.has(item.source.documentId)) return item;
    changedIds.push(item.id);
    return { ...item, included: false };
  };
  return {
    draft: {
      diagnoses: draft.diagnoses.map(leaveOut),
      medications: draft.medications.map(leaveOut),
    },
    changedIds,
  };
}

/** Ticks again exactly the items `excludeDocumentItems` unticked. */
export function restoreItems(draft: ReviewDraft, ids: readonly string[]): ReviewDraft {
  const back = new Set(ids);
  const restore = <T extends DiagnosisDraft | MedicationDraft>(item: T): T =>
    back.has(item.id) ? { ...item, included: true } : item;
  return {
    diagnoses: draft.diagnoses.map(restore),
    medications: draft.medications.map(restore),
  };
}
