import type { SelectedDocument } from "@/types/documents";

/**
 * Extraction integration boundary.
 *
 * The extraction backend is owned by another teammate and is NOT
 * implemented here. Frontend only sends the selected documents through
 * this adapter and reacts to success/failure. No OCR, no Mistral call,
 * no clinical logic. Nothing is uploaded or logged by this module.
 *
 * Final request/response shapes are TBD with the backend teammate;
 * `ExtractionResponse` is intentionally opaque until then.
 */

/** Backend response shape — to be agreed with the backend teammate. */
export type ExtractionResponse = unknown;

/** Success/failure reported by an adapter. */
export type ExtractionOutcome =
  | { status: "success"; response: ExtractionResponse }
  | { status: "failure"; message: string };

/**
 * Typed adapter. `extract` receives the selected documents and resolves
 * success or failure. It should reject/return failure with a safe,
 * human message only — never raw server bodies or patient data.
 */
export type ExtractionAdapter = {
  /** Backend integration point. */
  extract: (documents: SelectedDocument[]) => Promise<ExtractionOutcome>;
  /** Whether the backend supports cancelling an in-flight attempt. */
  supportsCancellation: boolean;
  /** Cancel an in-flight attempt (only if `supportsCancellation`). */
  cancel?: (attemptId: string) => void | Promise<void>;
};
