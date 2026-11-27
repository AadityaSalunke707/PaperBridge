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
  strength: string;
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
  /** Backend mg regex match: not reliably distinguishable from administered dose. */
  extractedMgMatch: string;
};
export type ReviewDraft = {
  diagnoses: DiagnosisDraft[];
  medications: MedicationDraft[];
};

export function toReviewDraft(view: ExtractionResultsView): ReviewDraft {
  return {
    diagnoses: view.diagnoses.map((item) => ({
      id: item.id,
      name: item.description ?? "",
      dateDiagnosed: "",
      status: "",
      statusText: "",
      severity: "",
      icdCode: "",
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
      strength: "",
      dose: "",
      route: "",
      form: "",
      // Backend `schedule` is a schedule fragment; retain exactly.
      frequency: item.schedule ?? "",
      status: "",
      statusText: "",
      specialInstructions: "",
      sourceWording: item.text ?? "",
      extractedMgMatch: item.strength ?? "",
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
    id, ingredient: "", product: "", strength: "", dose: "",
    route: "", form: "", frequency: "", status: "", statusText: "",
    specialInstructions: "", sourceWording: "", extractedMgMatch: "", source: {},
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
