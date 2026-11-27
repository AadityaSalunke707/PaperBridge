import { prepareFileForUpload } from "@/lib/prepare-upload";
import type { ExtractionAdapter } from "@/lib/extraction-adapter";
import {
  mergeResults,
  parseVerification,
  type SingleResult,
} from "@/lib/merge-extraction";

/**
 * Real extraction adapter. Sends each document to `/api/ocr`
 * (proxied to the backend by next.config.ts), validates the response at
 * runtime, and merges the per-document results for review.
 *
 * Failures are all-or-nothing and carry only a safe message: raw server
 * bodies and patient data are never surfaced or logged.
 */

const SAFE_ERROR = "We couldn’t process your documents.";
const REQUEST_TIMEOUT_MS = 150_000;

async function extractOne(file: File): Promise<SingleResult> {
  const prepared = await prepareFileForUpload(file);
  const form = new FormData();
  form.append("file", prepared, file.name);

  const response = await fetch("/api/ocr", {
    method: "POST",
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error("request failed");

  const parsed = parseVerification(await response.json());
  if (!parsed) throw new Error("unexpected response");
  return parsed;
}

export const httpExtractionAdapter: ExtractionAdapter = {
  supportsCancellation: false,
  async extract(documents) {
    if (documents.length === 0) {
      return { status: "failure", message: SAFE_ERROR };
    }
    try {
      // Sequential: gentler on the OCR endpoint and its rate limits.
      const results: Array<{ name: string; result: SingleResult }> = [];
      for (const doc of documents) {
        results.push({ name: doc.name, result: await extractOne(doc.file) });
      }
      return { status: "success", response: mergeResults(results) };
    } catch {
      return { status: "failure", message: SAFE_ERROR };
    }
  },
};
