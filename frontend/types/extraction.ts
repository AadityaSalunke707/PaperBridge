/**
 * Verified extraction shapes returned by the backend `/api/ocr` route.
 * Mirrors `paperbridgeapp/lib/paperbridge/verify-extraction.ts`.
 * In memory only — never persisted or logged.
 */

export type FieldStatus = "ok" | "unsure" | "empty";

export type VerifiedField = {
  id: string;
  label: string;
  /** Empty string when status is "empty". */
  value: string;
  status: FieldStatus;
  /** Plain-language reasons a human must look at it. */
  reasons: string[];
  codes: string[];
  page: number | null;
  /** Original text this value came from. */
  source: string | null;
  /** Set when several documents were merged. */
  document?: string;
};

export type VerifiedMedication = {
  id: string;
  page: number | null;
  source: string | null;
  substance: VerifiedField;
  strength: VerifiedField;
  schedule: VerifiedField;
};

export type ReviewData = {
  diagnoses: VerifiedField[];
  allergies: VerifiedField[];
  medications: VerifiedMedication[];
  flags: string[];
  documentCount: number;
};

/** What the reviewer has done to a field. Keyed by field id. */
export type FieldEdit = {
  value: string;
  /** Reviewer confirmed the value (or typed a correction). */
  resolved: boolean;
};
