"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

import { useDocumentSelection } from "@/hooks/use-document-selection";
import { formatFinalText, type ApprovalSnapshot } from "@/lib/approval-output";
import type { ExtractionAdapter, ExtractionProgress, ExtractionResponse } from "@/lib/extraction-adapter";
import { toExtractionResultsView } from "@/lib/extraction-results";
import { analyzePatientScope } from "@/lib/patient-identity";
import { draftForPatientGroup, toReviewDraft, type ReviewDraft } from "@/lib/review-draft";

/** Shared in-memory patient session (no persistence). */
type ClinicalState = {
  documentKey: string;
  response: ExtractionResponse;
  draft: ReviewDraft;
  revision: number;
  confirmed: boolean;
  approval: ApprovalSnapshot | null;
  groupApprovals: Record<string, ApprovalSnapshot>;
  groupConfirmed: Record<string, boolean>;
  groupOverrides: Record<string, string | null>;
};
type ExtractionAttempt = {
  documentKey: string;
  phase: "processing" | "error";
  progress: ExtractionProgress[] | null;
  message: string;
  id: number;
};
export type PatientSessionValue = ReturnType<typeof useDocumentSelection> & {
  clinical: ClinicalState | null;
  setExtraction: (response: ExtractionResponse) => void;
  extractionAttempt: ExtractionAttempt | null;
  startExtraction: (adapter: ExtractionAdapter, onComplete?: (response: ExtractionResponse) => void, retry?: boolean) => void;
  updateDraft: (draft: ReviewDraft, groupKey?: string) => void;
  setGroupConfirmed: (groupKey: string, checked: boolean) => void;
  approveGroup: (groupKey: string) => boolean;
  setGroupAssignment: (documentId: string, groupKey: string | null, previousKey: string | null) => void;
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
  const [attempt, setAttempt] = useState<ExtractionAttempt | null>(null);
  const attemptRef = useRef<ExtractionAttempt | null>(null);
  const attemptIdRef = useRef(0);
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
    attemptRef.current = null;
    setAttempt(null);
    clearDocuments(); // wipe files + revoke object URLs right away
    setState(null); // wipe extraction results, draft and approval
    setSessionEnding(true);
  }, [clearDocuments]);
  const documentKey = session.documents.map((doc) => doc.id).join("|");
  // Never expose results belonging to an earlier set of source documents.
  const clinical = state?.documentKey === documentKey ? state : null;
  const invalidateDocuments = useCallback(() => {
    attemptRef.current = null;
    setAttempt(null);
    setState(null);
  }, []);
  const setExtraction = useCallback((response: ExtractionResponse) => {
    try {
      const view = toExtractionResultsView(response, session.documents);
      setState((current) => ({
        documentKey, response, draft: toReviewDraft(view), revision: (current?.revision ?? 0) + 1,
        confirmed: false, approval: null,
        groupApprovals: {}, groupConfirmed: {}, groupOverrides: {},
      }));
    } catch {
      setState(null);
    }
  }, [documentKey, session.documents]);
  const startExtraction = useCallback((
    adapter: ExtractionAdapter,
    onComplete?: (response: ExtractionResponse) => void,
    retry = false,
  ) => {
    if (!session.documents.length || (attemptRef.current?.documentKey === documentKey &&
      (attemptRef.current.phase === "processing" || !retry))) return;
    const current: ExtractionAttempt = {
      documentKey, phase: "processing", progress: null,
      message: "We couldn’t process your documents.", id: ++attemptIdRef.current,
    };
    attemptRef.current = current;
    setAttempt(current);
    void adapter.extract(session.documents, (progress) => {
      if (attemptRef.current !== current) return;
      const previous = current.progress ?? session.documents.map((doc, index) => ({
        documentId: doc.id, documentName: doc.name, index: index + 1,
        total: session.documents.length, status: "queued" as const,
      }));
      current.progress = previous.map((item) => item.documentId === progress.documentId ? progress : item);
      setAttempt({ ...current });
    }).then((outcome) => {
      if (attemptRef.current !== current) return;
      if (outcome.status === "success") {
        onComplete?.(outcome.response);
        setExtraction(outcome.response);
      } else {
        current.phase = "error";
        current.message = outcome.message;
        setAttempt({ ...current });
      }
    }).catch(() => {
      if (attemptRef.current !== current) return;
      current.phase = "error";
      current.message = "Could not contact the extraction service. Try again.";
      setAttempt({ ...current });
    });
  }, [documentKey, session.documents, setExtraction]);
  const updateDraft = useCallback((draft: ReviewDraft, groupKey?: string) => {
    setState((current) => current && current.documentKey === documentKey
      ? { ...current, draft, revision: current.revision + 1, confirmed: false, approval: null,
        groupConfirmed: groupKey ? { ...current.groupConfirmed, [groupKey]: false } : {},
        groupApprovals: groupKey
          ? Object.fromEntries(Object.entries(current.groupApprovals).filter(([key]) => key !== groupKey))
          : {} }
      : current);
  }, [documentKey]);
  const setGroupConfirmed = useCallback((key: string, checked: boolean) => {
    setState((current) => current && current.documentKey === documentKey
      ? { ...current, groupConfirmed: { ...current.groupConfirmed, [key]: checked } } : current);
  }, [documentKey]);
  const setGroupAssignment = useCallback((documentId: string, key: string | null, previousKey: string | null) => {
    setState((current) => {
      if (!current || current.documentKey !== documentKey) return current;
      const affected = new Set([key, previousKey]);
      return {
        ...current,
        groupOverrides: { ...current.groupOverrides, [documentId]: key },
        draft: {
          diagnoses: current.draft.diagnoses.map((item) => item.origin === "manual" && item.source.documentId === documentId
            ? { ...item, source: { ...item.source, patientGroupKey: key ?? undefined } } : item),
          medications: current.draft.medications.map((item) => item.origin === "manual" && item.source.documentId === documentId
            ? { ...item, source: { ...item.source, patientGroupKey: key ?? undefined } } : item),
        },
        groupConfirmed: Object.fromEntries(Object.entries(current.groupConfirmed).filter(([group]) => !affected.has(group))),
        groupApprovals: Object.fromEntries(Object.entries(current.groupApprovals).filter(([group]) => !affected.has(group))),
      };
    });
  }, [documentKey]);
  const approveGroup = useCallback((key: string) => {
    if (!clinical?.groupConfirmed[key]) return false;
    const identity = toExtractionResultsView(clinical.response, session.documents).identity.documents;
    const scope = analyzePatientScope(identity);
    if (!scope.groups.some((group) => group.key === key)) return false;
    const ids = identity.filter((doc) => {
      const proposed = scope.groups.find((group) => group.documentIds.includes(doc.documentId))?.key;
      return (Object.hasOwn(clinical.groupOverrides, doc.documentId)
        ? clinical.groupOverrides[doc.documentId] : proposed) === key;
    }).map((doc) => doc.documentId);
    if (!ids.length) return false;
    const text = formatFinalText(draftForPatientGroup(clinical.draft, key, ids));
    if (!text.combinedText) return false;
    const snapshot: ApprovalSnapshot = Object.freeze({
      ...text, revision: clinical.revision, approvedAt: new Date().toISOString(),
    });
    setState((current) => current === clinical
      ? { ...current, groupApprovals: { ...current.groupApprovals, [key]: snapshot } } : current);
    return true;
  }, [clinical, session.documents]);
  const setConfirmed = useCallback((confirmed: boolean) => {
    setState((current) => current && current.documentKey === documentKey ? { ...current, confirmed } : current);
  }, [documentKey]);
  const clearApproval = useCallback(() => {
    setState((current) => current && current.documentKey === documentKey
      ? { ...current, confirmed: false, approval: null } : current);
  }, [documentKey]);
  const approve = useCallback(() => {
    if (!clinical?.confirmed || !formatFinalText(clinical.draft).combinedText.trim()) return false;
    const scope = analyzePatientScope(toExtractionResultsView(clinical.response, session.documents).identity.documents);
    if (scope.needsChoice || scope.unreadDocumentIds.length) return false; // legacy global flow cannot mix groups
    const snapshot: ApprovalSnapshot = Object.freeze({
      ...formatFinalText(clinical.draft), revision: clinical.revision, approvedAt: new Date().toISOString(),
    });
    setState((current) => current === clinical ? { ...current, approval: snapshot } : current);
    return true;
  }, [clinical, session.documents]);
  const value = useMemo<PatientSessionValue>(() => ({
    ...session, clinical, setExtraction, extractionAttempt: attempt?.documentKey === documentKey ? attempt : null,
    startExtraction, updateDraft, setGroupConfirmed, approveGroup, setGroupAssignment,
    setConfirmed, clearApproval, approve, endSession, sessionEnding,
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
  }), [session, clinical, attempt, documentKey, setExtraction, startExtraction, updateDraft, setGroupConfirmed, approveGroup, setGroupAssignment, setConfirmed, clearApproval, approve, endSession, sessionEnding, invalidateDocuments]);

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
