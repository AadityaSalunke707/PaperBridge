/**
 * Frontend shape for selected documents. In memory only — never
 * persisted, uploaded, or logged. Backend upload is a later step.
 */

/** Where a document came from. Displayed as Camera / Imported. */
export type DocumentSource = "camera" | "import";

/** A document selected on this device. */
export type SelectedDocument = {
  /** Stable id — not array position. */
  id: string;
  /** Original browser File. Untrusted; render names as plain text. */
  file: File;
  /** Display name (or fallback). Untrusted. */
  name: string;
  /** MIME type as reported by the browser; may be empty. */
  mimeType: string;
  /** camera | import */
  source: DocumentSource;
  /** Temporary object URL; revoked on removal/clear/unmount. */
  previewUrl?: string;
};

/** Called with the newly added valid files and their source. */
export type OnFilesSelected = (files: File[], source: DocumentSource) => void;
