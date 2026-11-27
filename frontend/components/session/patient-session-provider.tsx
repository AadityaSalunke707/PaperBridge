"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

import { useDocumentSelection } from "@/hooks/use-document-selection";
import { formatFinalText, type ApprovalSnapshot } from "@/lib/approval-output";
import type { ExtractionResponse } from "@/lib/extraction-adapter";
import { toExtractionResultsView } from "@/lib/extraction-results";
import { toReviewDraft, type ReviewDraft } from "@/lib/review-draft";

/** Shared in-memory patient session (no persistence). */
type ClinicalState = {
  documentKey: string;
  response: ExtractionResponse;
  draft: ReviewDraft;
  revision: number;
  confirmed: boolean;
  approval: ApprovalSnapshot | null;
};
export type PatientSessionValue = ReturnType<typeof useDocumentSelection> & {
  clinical: ClinicalState | null;
  setExtraction: (response: ExtractionResponse) => void;
  updateDraft: (draft: ReviewDraft) => void;
  setConfirmed: (checked: boolean) => void;
  clearApproval: () => void;
  /** Finish: wipes documents, results and approval immediately. */
  endSession: () => void;
  /** True between Finish and arriving back on the start page. */
  sessionEnding: boolean;
  approve: () => boolean;
};

const PatientSessionContext = createContext<PatientSessionValue | null>(null);

/**
 * Small session context. Mounted above routes so selected documents
 * survive navigation and component remounts. Files stay in memory;
 * object URLs are revoked by the underlying hook.
 */
export function PatientSessionProvider({ children }: { children: ReactNode }) {
  const session = useDocumentSelection();
  const [state, setState] = useState<ClinicalState | null>(null);
  const pathname = usePathname();
  // True from "Finish session" until we are back on the start page. Lets the
  // empty-session screens stay blank during the hand-off instead of flashing.
  const [sessionEnding, setSessionEnding] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (pathname === "/" && sessionEnding) setSessionEnding(false);
  }
  const { clearSession: clearDocuments } = session;
  const endSession = useCallback(() => {
    clearDocuments(); // wipe files + revoke object URLs right away
    setState(null); // wipe extraction results, draft and approval
    setSessionEnding(true);
  }, [clearDocuments]);
  const documentKey = session.documents.map((doc) => doc.id).join("|");
  // Never expose results belonging to an earlier set of source documents.
  const clinical = state?.documentKey === documentKey ? state : null;
  const invalidateDocuments = useCallback(() => setState(null), []);
  const setExtraction = useCallback((response: ExtractionResponse) => {
    try {
      const view = toExtractionResultsView(response, session.documents);
      setState((current) => ({
        documentKey, response, draft: toReviewDraft(view), revision: (current?.revision ?? 0) + 1,
        confirmed: false, approval: null,
      }));
    } catch {
      setState(null);
    }
  }, [documentKey, session.documents]);
  const updateDraft = useCallback((draft: ReviewDraft) => {
    setState((current) => current && current.documentKey === documentKey
      ? { ...current, draft, revision: current.revision + 1, confirmed: false, approval: null }
      : current);
  }, [documentKey]);
  const setConfirmed = useCallback((confirmed: boolean) => {
    setState((current) => current && current.documentKey === documentKey ? { ...current, confirmed } : current);
  }, [documentKey]);
  const clearApproval = useCallback(() => {
    setState((current) => current && current.documentKey === documentKey
      ? { ...current, confirmed: false, approval: null } : current);
  }, [documentKey]);
  const approve = useCallback(() => {
    if (!clinical?.confirmed || !formatFinalText(clinical.draft).combinedText.trim()) return false;
    const snapshot: ApprovalSnapshot = Object.freeze({
      ...formatFinalText(clinical.draft), revision: clinical.revision, approvedAt: new Date().toISOString(),
    });
    setState((current) => current === clinical ? { ...current, approval: snapshot } : current);
    return true;
  }, [clinical]);
  const value = useMemo<PatientSessionValue>(() => ({
    ...session, clinical, setExtraction, updateDraft, setConfirmed, clearApproval, approve, endSession, sessionEnding,
    addFiles: (files, source, newPatient) => {
      const result = session.addFiles(files, source, newPatient);
      if (result.added.length) invalidateDocuments();
      return result;
    },
    removeDocument: (id) => {
      const removed = session.removeDocument(id);
      if (removed) invalidateDocuments();
      return removed;
    },
    restoreDocument: (doc) => { session.restoreDocument(doc); invalidateDocuments(); },
    clearSession: () => { session.clearSession(); invalidateDocuments(); },
  }), [session, clinical, setExtraction, updateDraft, setConfirmed, clearApproval, approve, endSession, sessionEnding, invalidateDocuments]);

  return (
    <PatientSessionContext.Provider value={value}>
      {children}
    </PatientSessionContext.Provider>
  );
}

export function usePatientSession(): PatientSessionValue {
  const context = useContext(PatientSessionContext);
  if (!context) {
    throw new Error(
      "usePatientSession must be used within a PatientSessionProvider",
    );
  }
  return context;
}
