"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import { useDocumentSelection } from "@/hooks/use-document-selection";

/** Shared in-memory patient session (no persistence). */
export type PatientSessionValue = ReturnType<typeof useDocumentSelection>;

const PatientSessionContext = createContext<PatientSessionValue | null>(null);

/**
 * Small session context. Mounted above routes so selected documents
 * survive navigation and component remounts. Files stay in memory;
 * object URLs are revoked by the underlying hook.
 */
export function PatientSessionProvider({ children }: { children: ReactNode }) {
  const session = useDocumentSelection();
  const value = useMemo(() => session, [session]);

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
