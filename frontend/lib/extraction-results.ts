import type {
  BatchExtractionResponse,
  DiagnosisEntry,
  DocumentExtractionResult,
  ExtractionResponse,
  MedicationEntry,
  OcrSuccessResponse,
} from "@/lib/extraction-adapter";
import {
  comparePatientNames,
  extractPatientName,
  type PatientIdentityComparison,
} from "@/lib/patient-identity";
import type { SelectedDocument } from "@/types/documents";

/**
 * Frontend view-model for the extraction-results screen.
 *
 * Small typed adapter that normalises the ACTUAL backend response for
 * display WITHOUT changing clinical meaning. Original `raw` backend
 * response is preserved. No fabricated data. No unit conversion. No
 * inference of confirmed/suspected/negated. No clinical
 * reconciliation. Unsupported info is marked unavailable, not guessed.
 *
 * Backend reality (see `paperbridgeapp/app/api/ocr/route.ts` +
 * `lib/paperbridge/extract-discharge-letter.ts`):
 *   per-document `POST /api/ocr` →
 *   { diagnoses, allergies, medications, flags, pageCount, rawPages }
 *   diagnoses: { text, page, name, diagnosedAt, status, severity, icdCode }
 *   allergies: { text, page }
 *   medications: { text, page, substance, dosage, dosageUnit, administration,
 *                  frequency, timing, status, specialInstructions }
 * Patient names are conservatively parsed from OCR text; identity is not
 * verified. NO document date, NO medication form/product-name mapping,
 * NO source coordinates,
 * NO confidence score, NO conflict detection, NO cross-document match.
 */

export type ExtractionWarningOrigin = "backend" | "frontend-derived";

export type ExtractionWarning = {
  id: string;
  message: string;
  origin: ExtractionWarningOrigin;
  /** Source document, if known. */
  sourceDocumentId?: string;
  sourceName?: string;
  /** Source page, if known. */
  page?: number;
  /** Element id to scroll to, if applicable. */
  targetId?: string;
};

export type DiagnosisItem = {
  id: string;
  /** Original full wording, including any uncertainty. */
  text: string;
  /** Concise diagnosis name for the card title. */
  description: string;
  diagnosedAt: string | null;
  status: string | null;
  severity: string | null;
  icdCode: string | null;
  page?: number;
  sourceDocumentId?: string;
  sourceName?: string;
  /** Not available from backend; never inferred. */
  sourceDate?: string;
};

export type MedicationItem = {
  id: string;
  /** Original full wording, preserved. */
  text: string;
  /** Active ingredient / substance; null = not identified. */
  substance: string | null;
  /** Dose amount and unit from structured extraction. */
  dosage: string | null;
  dosageUnit: string | null;
  administration: string | null;
  frequency: string | null;
  timing: string | null;
  status: string | null;
  specialInstructions: string | null;
  /** Legacy schedule field retained for older API responses. */
  schedule: string | null;
  page?: number;
  sourceDocumentId?: string;
  sourceName?: string;
  sourceDate?: string;
};

export type DocumentStatus =
  | "processed"
  | "failed"
  | "unknown";

export type DocumentSummary = {
  id: string;
  name: string;
  status: DocumentStatus;
  /** Backend page count if known; never invented. */
  pageCount?: number;
  /** Object URL for preview if available. */
  previewUrl?: string;
  mimeType?: string;
  /** Processing message for failed docs; safe. */
  message?: string;
};

export type ExtractionResultsView = {
  /** Original, untouched response. */
  raw: ExtractionResponse;
  documents: DocumentSummary[];
  diagnoses: DiagnosisItem[];
  medications: MedicationItem[];
  warnings: ExtractionWarning[];
  /** Counts that are actually known. */
  processedCount: number;
  failedCount: number;
  totalCount: number;
  partial: boolean;
  /** No usable extraction result / unsupported shape. */
  hasUsableResult: boolean;
  /**
   * Patient-name comparison from OCR pages; matching names do not verify
   * identity.
   */
  identity: PatientIdentityComparison;
  /** Document date availability. Backend provides none. */
  documentDateAvailable: false;
};

export type DocumentExtractionDetails = Pick<
  ExtractionResultsView,
  "diagnoses" | "medications" | "warnings"
>;

/* ---------- shape guards (no `any`, no crash) ---------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function isOcrSuccess(v: unknown): v is OcrSuccessResponse {
  return (
    isRecord(v) &&
    Array.isArray(v.diagnoses) &&
    Array.isArray(v.medications) &&
    Array.isArray(v.flags)
  );
}

function isBatch(v: unknown): v is BatchExtractionResponse {
  return isRecord(v) && Array.isArray(v.results);
}

function asPage(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= 1 ? v : undefined;
}

/* ---------- adapter ---------- */

export function toExtractionResultsView(
  response: ExtractionResponse,
  selectedDocuments: SelectedDocument[],
): ExtractionResultsView {
  const warnings: ExtractionWarning[] = [];
  const diagnoses: DiagnosisItem[] = [];
  const medications: MedicationItem[] = [];

  // Per-document selected files keyed by stable id (original files kept).
  const selectedById = new Map(
    selectedDocuments.map((d) => [d.id, d] as const),
  );

  // --- Determine per-document results (per-doc backend; NOT aggregated). ---
  let perDoc: Array<{
    documentId?: string;
    name?: string;
    status: DocumentStatus;
    message?: string;
    body?: OcrSuccessResponse;
  }> = [];

  if (isBatch(response)) {
    perDoc = response.results.map((r: DocumentExtractionResult) => ({
      documentId: r.documentId,
      name: r.name,
      status: r.status === "success" ? "processed" : "failed",
      message: r.status === "failure" ? r.message : undefined,
      body: isOcrSuccess(r.response) ? r.response : undefined,
    }));
  } else if (isOcrSuccess(response)) {
    // Single aggregated doc (defensive; adapter normally returns batch).
    perDoc = [{ status: "processed", body: response }];
  } else {
    perDoc = [];
  }

  // --- Document summaries (processing status only if known). ---
  const documents: DocumentSummary[] = perDoc.map((d, index) => {
    const sel = d.documentId
      ? selectedById.get(d.documentId)
      : selectedDocuments.length === 1
        ? selectedDocuments[0]
        : undefined;
    const id = d.documentId ?? sel?.id ?? `doc-${index}`;
    const name = d.name ?? sel?.name ?? `Document ${index + 1}`;
    return {
      id,
      name,
      status: d.status,
      pageCount:
        d.body && typeof d.body.pageCount === "number"
          ? d.body.pageCount
          : undefined, // not invented
      previewUrl: sel?.previewUrl,
      mimeType: sel?.mimeType,
      message: d.message,
    };
  });

  // Selected docs with no matching result (still in session; result may
  // not correspond). Keep honest "unknown" entries.
  for (const sel of selectedDocuments) {
    if (!documents.some((d) => d.id === sel.id)) {
      documents.push({
        id: sel.id,
        name: sel.name,
        status: "unknown",
        previewUrl: sel.previewUrl,
        mimeType: sel.mimeType,
      });
    }
  }

  const identity = comparePatientNames(
    selectedDocuments.map((selectedDocument) => {
      const result =
        perDoc.find(
          (document) => document.documentId === selectedDocument.id,
        ) ??
        (selectedDocuments.length === 1 &&
        perDoc.length === 1 &&
        !perDoc[0].documentId
          ? perDoc[0]
          : undefined);
      const patientName =
        result?.status === "processed" && result.body
          ? extractPatientName(result.body.rawPages)
          : null;

      return {
        documentId: selectedDocument.id,
        documentName: selectedDocument.name,
        status: result?.status ?? "unknown",
        patientName,
      };
    }),
  );

  const processedCount = perDoc.filter((d) => d.status === "processed").length;
  const failedCount = perDoc.filter((d) => d.status === "failed").length;
  const totalCount = documents.length;

  // --- Clinical items + backend warnings per document. ---
  perDoc.forEach((d, docIndex) => {
    const sel = d.documentId
      ? selectedById.get(d.documentId)
      : selectedDocuments.length === 1
        ? selectedDocuments[0]
        : undefined;
    const sourceDocumentId = d.documentId ?? sel?.id;
    const sourceName = d.name ?? sel?.name ?? `Document ${docIndex + 1}`;
    const body = d.body;

    if (d.status === "failed") {
      warnings.push({
        id: `warn-failed-${sourceDocumentId ?? docIndex}`,
        message: `One document could not be processed.`,
        origin: "backend",
        sourceDocumentId,
        sourceName,
        targetId: `doc-${sourceDocumentId ?? docIndex}`,
      });
      // (backend `message` intentionally not surfaced raw)
    }

    if (!body) return;

    // Extraction/schema follow-up: allergy statements may arrive as diagnoses.
    // Keep backend classification intact; never reclassify by frontend keywords.
    body.diagnoses.forEach((e: DiagnosisEntry, i: number) => {
      diagnoses.push({
        id: `${sourceDocumentId ?? docIndex}-diagnosis-${i}`,
        text: e.text,
        description: e.name?.trim() ?? "",
        diagnosedAt: e.diagnosedAt,
        status: e.status,
        severity: e.severity,
        icdCode: e.icdCode,
        page: asPage(e.page),
        sourceDocumentId,
        sourceName,
      });
    });

    body.medications.forEach((m: MedicationEntry, i: number) => {
      medications.push({
        id: `${sourceDocumentId ?? docIndex}-medication-${i}`,
        text: m.text,
        substance: m.substance && m.substance.trim() ? m.substance : null,
        dosage: m.dosage,
        dosageUnit: m.dosageUnit,
        administration: m.administration,
        frequency: m.frequency,
        timing: m.timing,
        status: m.status,
        specialInstructions: m.specialInstructions,
        schedule: m.schedule && m.schedule.trim() ? m.schedule : null,
        page: asPage(m.page),
        sourceDocumentId,
        sourceName,
      });
    });

    // Only actionable backend flags become warning items. Known generic
    // guidance and optional absence notes remain in `raw`, not errors.
    body.flags.forEach((flag, i) => {
      if (isNonActionableFlag(flag)) return;
      const medicationDetail = flag.startsWith("Medication entry on page ");
      warnings.push({
        id: `warn-flag-${sourceDocumentId ?? docIndex}-${i}`,
        message: flag,
        origin: "backend",
        sourceDocumentId,
        sourceName,
        targetId: medicationDetail ? "medications-heading" : `doc-${sourceDocumentId ?? docIndex}`,
      });
    });
  });

  const deduped = dedupeWarnings(warnings);

  const hasUsableResult =
    processedCount > 0 || diagnoses.length > 0 || medications.length > 0;

  return {
    raw: response,
    documents,
    diagnoses,
    medications,
    warnings: deduped,
    processedCount,
    failedCount,
    totalCount,
    partial: failedCount > 0,
    hasUsableResult,
    identity,
    documentDateAvailable: false,
  };
}

export function getDocumentExtractionDetails(
  view: ExtractionResultsView,
  documentId: string,
): DocumentExtractionDetails {
  const allowUnattributedItems = view.documents.length === 1;
  const belongsToDocument = (item: {
    sourceDocumentId?: string;
  }) =>
    item.sourceDocumentId === documentId ||
    (allowUnattributedItems && !item.sourceDocumentId);

  return {
    diagnoses: view.diagnoses.filter(belongsToDocument),
    medications: view.medications.filter(belongsToDocument),
    warnings: view.warnings.filter(
      (warning) =>
        !warning.sourceDocumentId || warning.sourceDocumentId === documentId,
    ),
  };
}

function isNonActionableFlag(flag: string): boolean {
  // Exact known backend templates only; no broad clinical keyword filtering.
  return flag === "Review every extracted item against the original letter before use. OCR confidence scores are not available." ||
    flag === "No diagnosis entries were detected. Check the original letter." ||
    flag === "No medication entries were detected. Check the original letter." ||
    flag === "No allergy information was detected. This does not mean the patient has no allergies; check the original letter." ||
    /^(?:Medication|Diagnosis) entry on page \d+ has no detected /i.test(flag);
}

function dedupeWarnings(warnings: ExtractionWarning[]): ExtractionWarning[] {
  const seen = new Set<string>();
  const out: ExtractionWarning[] = [];
  for (const w of warnings) {
    const key = `${w.origin}|${w.message}|${w.sourceDocumentId ?? ""}|${w.page ?? ""}`;
    if (seen.has(key)) continue; // don't count same issue repeatedly
    seen.add(key);
    out.push(w);
  }
  return out;
}

/** Safe message for unsupported/invalid response shapes. */
export const UNSUPPORTED_RESULT_MESSAGE =
  "We couldn’t display the extraction result.";
