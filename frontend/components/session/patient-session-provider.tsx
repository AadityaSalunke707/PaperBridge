"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { useDocumentSelection } from "@/hooks/use-document-selection";
import type { ReviewData } from "@/types/extraction";

/** Shared in-memory patient session (no persistence). */
export type PatientSessionValue = ReturnType<typeof useDocumentSelection> & {
  /** Verified extraction awaiting human review. Memory only. */
  review: ReviewData | null;
  setReview: (data: ReviewData | null) => void;
};

const PatientSessionContext = createContext<PatientSessionValue | null>(null);

/**
 * Small session context. Mounted above routes so selected documents
 * survive navigation and component remounts. Files stay in memory;
 * object URLs are revoked by the underlying hook.
 */
export function PatientSessionProvider({ children }: { children: ReactNode }) {
  const session = useDocumentSelection();
  const [review, setReview] = useState<ReviewData | null>(null);
  const value = useMemo(
    () => ({ ...session, review, setReview }),
    [session, review],
  );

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
