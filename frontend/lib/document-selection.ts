import type { DocumentSource, SelectedDocument } from "@/types/documents";

/**
 * Document selection configuration and validation.
 *
 * Kept separate from any backend upload. No file-size or page-count
 * limits are invented — `null` means "not enforced here"; set once
 * agreed with the backend.
 */

/** Supported document types. Confirm with backend. */
export const SUPPORTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
] as const;

/** Extension fallback when the browser reports no MIME type. */
export const SUPPORTED_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".pdf",
] as const;

export const SUPPORTED_TYPES_LABEL = "JPEG, PNG, PDF";

/** Scan picker hint. Validity is still checked by `isSupportedDocument`. */
export const SCAN_ACCEPT = "image/*";

/** Import picker hint: JPEG, PNG, PDF. */
export const IMPORT_ACCEPT = [...SUPPORTED_EXTENSIONS, ...SUPPORTED_MIME_TYPES].join(
  ",",
);

/** Not agreed yet; no limit enforced on the frontend. */
export const MAX_FILE_SIZE_BYTES: number | null = null;
export const MAX_DOCUMENT_COUNT: number | null = null;

const PREVIEW_IMAGE_MIME_TYPES = ["image/jpeg", "image/png"];
const PREVIEW_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png"];

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

/**
 * A file is supported if its MIME type is supported, or — when the
 * browser reports no type or a generic one — its extension matches.
 * Nothing is relabelled; the backend verifies content.
 */
export function isSupportedDocument(file: File): boolean {
  const mimeType = file.type.toLowerCase();

  if ((SUPPORTED_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return true;
  }

  const typeUnknown = mimeType === "" || mimeType === "application/octet-stream";
  if (
    typeUnknown &&
    (SUPPORTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))
  ) {
    return true;
  }

  return false;
}

/** Split incoming files; valid selections are kept when others are invalid. */
export function partitionSupportedFiles(files: File[]): {
  supported: File[];
  unsupported: File[];
} {
  const supported: File[] = [];
  const unsupported: File[] = [];

  for (const file of files) {
    (isSupportedDocument(file) ? supported : unsupported).push(file);
  }

  return { supported, unsupported };
}

/** Whether a file can be previewed as an image with an object URL. */
export function isPreviewableImage(file: File): boolean {
  const mimeType = file.type.toLowerCase();

  if (PREVIEW_IMAGE_MIME_TYPES.includes(mimeType)) return true;

  const typeUnknown = mimeType === "" || mimeType === "application/octet-stream";
  return typeUnknown && PREVIEW_IMAGE_EXTENSIONS.includes(extensionOf(file.name));
}

/** Stable unique id (not array position). */
export function createDocumentId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Build a SelectedDocument; creates a temporary object URL for image previews. */
export function toSelectedDocument(
  file: File,
  source: DocumentSource,
): SelectedDocument {
  return {
    id: createDocumentId(),
    file,
    name: file.name || "Untitled document",
    mimeType: file.type,
    source,
    previewUrl: isPreviewableImage(file) ? URL.createObjectURL(file) : undefined,
  };
}

/** Revoke a document's temporary object URL. Safe to call more than once. */
export function revokePreviewUrl(document: SelectedDocument): void {
  if (document.previewUrl) URL.revokeObjectURL(document.previewUrl);
}

/** Human-readable size from the real byte count. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;

  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}
