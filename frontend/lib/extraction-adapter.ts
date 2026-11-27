import type { SelectedDocument } from "@/types/documents";

/**
 * Extraction integration boundary (frontend).
 *
 * The extraction backend is owned by another teammate. Frontend sends
 * selected documents through this adapter and reacts to success /
 * failure / partial results per the ACTUAL backend contract. No OCR,
 * no Mistral call in the browser, no clinical logic, no fake results,
 * nothing logged. NOT NEXT_PUBLIC_*.
 */

/** Backend `POST /api/ocr` response (see backend extract-discharge-letter). */
export type EvidenceEntry = { text: string; page: number };
export type DiagnosisEntry = EvidenceEntry & {
  name: string | null;
  diagnosedAt: string | null;
  status: string | null;
  severity: string | null;
  icdCode: string | null;
};
export type MedicationEntry = EvidenceEntry & {
  substance: string | null;
  dosage: string | null;
  dosageUnit: string | null;
  administration: string | null;
  frequency: string | null;
  timing: string | null;
  status: string | null;
  specialInstructions: string | null;
  schedule: string | null;
};
export type DischargeExtraction = {
  diagnoses: DiagnosisEntry[];
  allergies: EvidenceEntry[];
  medications: MedicationEntry[];
  flags: string[];
  pageCount: number;
};
export type OcrPage = { markdown: string };
/** Actual success body of one `POST /api/ocr`. */
export type OcrSuccessResponse = DischargeExtraction & { rawPages: OcrPage[] };

/** Batch result. `success` ONLY if every document succeeded. */
export type BatchExtractionResponse = {
  results: DocumentExtractionResult[];
  succeeded: number;
  failed: number;
};

/** Per-document result; preserves file-to-result association. */
export type DocumentExtractionResult = {
  documentId: string;
  name: string;
  status: "success" | "failure";
  response?: OcrSuccessResponse;
  message?: string; // safe; no raw server/patient data
};

/** Backend response shape (per document); batch preserves associations. */
export type ExtractionResponse = OcrSuccessResponse | BatchExtractionResponse;

/** Success/failure reported by an adapter. */
export type ExtractionOutcome =
  | { status: "success"; response: ExtractionResponse }
  | { status: "failure"; message: string };

/**
 * Typed adapter. `extract` receives the selected documents and resolves
 * success/failure. Failure messages are safe; never raw server bodies
 * or patient data.
 */
export type ExtractionAdapter = {
  extract: (documents: SelectedDocument[]) => Promise<ExtractionOutcome>;
  /** Whether the backend supports cancelling an in-flight attempt. */
  supportsCancellation: boolean;
  cancel?: (attemptId: string) => void | Promise<void>;
};

/** Safe generic message. */
const SAFE_ERROR = "We couldn’t process your documents.";

/**
 * Real adapter: one `POST /api/extract` (proxy -> backend `POST
 * /api/ocr`) per document, multipart field `file`. Backend takes ONE
 * file per request (PDF/JPEG/PNG, <=20 MB). Sends the selected `File`
 * unchanged; never re-labels/converts. Same-origin. No secrets.
 *
 * No partial success is presented as success; per-document results
 * preserve file-to-result associations. No full results screen here.
 */
export function createBackendExtractionAdapter(
  endpoint = "/api/extract",
): ExtractionAdapter {
  return {
    supportsCancellation: false, // backend /api/ocr has no cancel endpoint
    async extract(documents): Promise<ExtractionOutcome> {
      if (documents.length === 0) {
        return { status: "failure", message: SAFE_ERROR };
      }

      const results = await Promise.all(
        documents.map((doc) => submitOne(endpoint, doc)),
      );

      const succeeded = results.filter((r) => r.status === "success").length;
      const failed = results.length - succeeded;

      // No partial success presented as success; no fake results.
      if (failed > 0) {
        return { status: "failure", message: SAFE_ERROR };
      }

      return { status: "success", response: { results, succeeded, failed } };
    },
  };
}

async function submitOne(
  endpoint: string,
  doc: SelectedDocument,
): Promise<DocumentExtractionResult> {
  try {
    const form = new FormData();
    form.append("file", doc.file, doc.name); // original File, unchanged

    const response = await fetch(endpoint, { method: "POST", body: form });
    const text = await response.text();

    if (!response.ok) {
      return { documentId: doc.id, name: doc.name, status: "failure", message: SAFE_ERROR };
    }

    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      return { documentId: doc.id, name: doc.name, status: "failure", message: SAFE_ERROR };
    }

    return {
      documentId: doc.id,
      name: doc.name,
      status: "success",
      response: parsed as OcrSuccessResponse,
    };
  } catch {
    return { documentId: doc.id, name: doc.name, status: "failure", message: SAFE_ERROR };
  }
}
