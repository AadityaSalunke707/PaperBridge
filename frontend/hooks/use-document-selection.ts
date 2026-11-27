"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  partitionSupportedFiles,
  revokePreviewUrl,
  toSelectedDocument,
} from "@/lib/document-selection";
import type { DocumentSource, SelectedDocument } from "@/types/documents";

/** Result of adding files. */
export type AddFilesResult = {
  /** Newly added documents (valid files only). */
  added: SelectedDocument[];
  /** Names of rejected files (untrusted; render as plain text). */
  rejectedFileNames: string[];
};

/**
 * In-memory state for the patient session's documents. Nothing is
 * persisted or uploaded. Object URLs are revoked when a document is
 * removed, when the session is cleared, and when this hook unmounts —
 * never while a preview still needs them. Kept in a provider so it
 * survives view navigation and remounts.
 */
export function useDocumentSelection() {
  const [documents, setDocuments] = useState<SelectedDocument[]>([]);
  const [rejectedFileNames, setRejectedFileNames] = useState<string[]>([]);

  // Mirror for cleanup without reading state inside effects.
  const documentsRef = useRef<SelectedDocument[]>([]);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  // Revoke any remaining object URLs when the session itself unmounts.
  useEffect(() => {
    return () => {
      documentsRef.current.forEach(revokePreviewUrl);
    };
  }, []);

  /** Add validated files; report invalid ones; keep valid ones; append. */
  const addFiles = useCallback(
    (incoming: File[] | null, source: DocumentSource): AddFilesResult => {
      // Cancelled picker / empty selection: no error, no empty entry.
      if (!incoming || incoming.length === 0) {
        return { added: [], rejectedFileNames: [] };
      }

      const { supported, unsupported } = partitionSupportedFiles(incoming);
      const rejected = unsupported.map((file) => file.name || "Untitled file");
      setRejectedFileNames(rejected);

      if (supported.length === 0) {
        return { added: [], rejectedFileNames: rejected };
      }

      const added = supported.map((file) => toSelectedDocument(file, source));
      setDocuments((previous) => [...previous, ...added]);
      return { added, rejectedFileNames: rejected };
    },
    [],
  );

  /** Remove a document by stable id; revoke its object URL. */
  const removeDocument = useCallback((id: string) => {
    const removed = documentsRef.current.find((doc) => doc.id === id);
    if (removed) revokePreviewUrl(removed);

    setDocuments((previous) => previous.filter((doc) => doc.id !== id));
    setRejectedFileNames([]);
  }, []);

  /** Clear the whole session; revoke every object URL. */
  const clearSession = useCallback(() => {
    documentsRef.current.forEach(revokePreviewUrl);
    setDocuments([]);
    setRejectedFileNames([]);
  }, []);

  const clearRejectedFiles = useCallback(() => setRejectedFileNames([]), []);

  return {
    documents,
    rejectedFileNames,
    addFiles,
    removeDocument,
    clearSession,
    clearRejectedFiles,
  };
}
