"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  partitionSupportedFiles,
  revokePreviewUrl,
  toSelectedDocument,
} from "@/lib/document-selection";
import type {
  DocumentSource,
  OnFilesSelected,
  SelectedDocument,
} from "@/types/documents";

/**
 * Local in-memory state for selected documents. Nothing is persisted
 * or uploaded. Object URLs are revoked on removal and on unmount.
 */
export function useDocumentSelection(onFilesSelected?: OnFilesSelected) {
  const [documents, setDocuments] = useState<SelectedDocument[]>([]);
  const [rejectedFileNames, setRejectedFileNames] = useState<string[]>([]);

  // Mirror for cleanup without reading state inside effects.
  const documentsRef = useRef<SelectedDocument[]>([]);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  useEffect(() => {
    return () => {
      documentsRef.current.forEach(revokePreviewUrl);
    };
  }, []);

  /** Add validated files; report invalid ones; keep valid ones. */
  const addFiles = useCallback(
    (incoming: File[] | null, source: DocumentSource) => {
      // Cancelled picker / empty selection: no error, no empty entry.
      if (!incoming || incoming.length === 0) return;

      const { supported, unsupported } = partitionSupportedFiles(incoming);
      setRejectedFileNames(unsupported.map((file) => file.name || "Untitled file"));

      if (supported.length === 0) return;

      const added = supported.map((file) => toSelectedDocument(file, source));
      setDocuments((previous) => [...previous, ...added]);
      onFilesSelected?.(supported, source);
    },
    [onFilesSelected],
  );

  /** Remove a document by stable id; revoke its object URL. */
  const removeDocument = useCallback((id: string) => {
    const removed = documentsRef.current.find((doc) => doc.id === id);
    if (removed) revokePreviewUrl(removed);

    setDocuments((previous) => previous.filter((doc) => doc.id !== id));
    setRejectedFileNames([]);
  }, []);

  const clearRejectedFiles = useCallback(() => setRejectedFileNames([]), []);

  return {
    documents,
    rejectedFileNames,
    addFiles,
    removeDocument,
    clearRejectedFiles,
  };
}
