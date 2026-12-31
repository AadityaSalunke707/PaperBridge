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

export type ExtractionProgress = {
  documentId: string;
  documentName: string;
  index: number;
  total: number;
  status: "queued" | "processing" | "complete" | "failed";
  message?: string;
};

/**
 * Typed adapter. `extract` receives the selected documents and resolves
 * success/failure. Failure messages are safe; never raw server bodies
 * or patient data.
 */
export type ExtractionAdapter = {
  extract: (
    documents: SelectedDocument[],
    onProgress?: (progress: ExtractionProgress) => void,
  ) => Promise<ExtractionOutcome>;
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
 * Documents are submitted in order, one at a time. No partial success is
 * presented as success; progress preserves file-to-result associations.
 */
export function createBackendExtractionAdapter(
  endpoint = "/api/extract",
): ExtractionAdapter {
  return {
    supportsCancellation: false, // backend /api/ocr has no cancel endpoint
    async extract(documents, onProgress): Promise<ExtractionOutcome> {
      if (documents.length === 0) {
        return { status: "failure", message: SAFE_ERROR };
      }

      const results: DocumentExtractionResult[] = [];
      for (const [index, doc] of documents.entries()) {
        onProgress?.({
          documentId: doc.id,
          documentName: doc.name,
          index: index + 1,
          total: documents.length,
          status: "processing",
        });

        const result = await submitOne(endpoint, doc);
        results.push(result);
        onProgress?.({
          documentId: doc.id,
          documentName: doc.name,
          index: index + 1,
          total: documents.length,
          status: result.status === "success" ? "complete" : "failed",
          message: result.message,
        });
      }

      const succeeded = results.filter((r) => r.status === "success").length;
      const failed = results.length - succeeded;

      // No partial success presented as success; no fake results.
      if (failed > 0) {
        const failureMessages = [
          ...new Set(
            results
              .filter((result) => result.status === "failure")
              .map((result) => result.message)
              .filter((message): message is string => Boolean(message)),
          ),
        ];
        return {
          status: "failure",
          message:
            failureMessages.length === 1
              ? failureMessages[0]
              : `Could not process ${failed} of ${results.length} documents. Review the failed items and try again.`,
        };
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

    if (!response.ok) {
      return {
        documentId: doc.id,
        name: doc.name,
        status: "failure",
        message: await responseErrorMessage(response),
      };
    }

    const text = await response.text();
    if (!text) {
      return {
        documentId: doc.id,
        name: doc.name,
        status: "failure",
        message: "The extraction service returned an empty response.",
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        documentId: doc.id,
        name: doc.name,
        status: "failure",
        message: "The extraction service returned an invalid response.",
      };
    }

    return {
      documentId: doc.id,
      name: doc.name,
      status: "success",
      response: parsed as OcrSuccessResponse,
    };
  } catch {
    return {
      documentId: doc.id,
      name: doc.name,
      status: "failure",
      message: "Could not contact the extraction service. Check the frontend and backend servers.",
    };
  }
}

async function responseErrorMessage(response: Response): Promise<string> {
  if (
    response.headers.get("X-PaperBridge-Proxy") === "backend-unreachable"
  ) {
    return "The extraction backend could not be reached. Check that the backend server is running and its URL is configured correctly.";
  }
  if (response.status === 504) {
    return "The extraction request timed out. Try again; if it repeats, check the backend and OCR provider.";
  }
  if (response.status === 413) {
    return "This document exceeds the extraction backend’s 20 MB limit.";
  }
  if (response.status === 415) {
    return "This document format is not supported by the extraction backend.";
  }
  if (response.status === 422) {
    return "No readable text was returned. Retake or import a clearer scan.";
  }
  if (response.status >= 500) {
    const backendMessage = await responseBodyErrorMessage(response);
    if (backendMessage) return backendMessage;
  }
  if (response.status === 503) {
    return "The extraction backend is not configured. Check its server environment.";
  }
  if (response.status >= 500) {
    return `OCR processing failed (HTTP ${response.status}). Check the backend and OCR provider.`;
  }
  return SAFE_ERROR;
}

async function responseBodyErrorMessage(
  response: Response,
): Promise<string | null> {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return null;
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("error" in body) ||
    typeof body.error !== "string"
  ) {
    return null;
  }

  const message = body.error.trim();
  return message.length > 0 && message.length <= 300 ? message : null;
}
