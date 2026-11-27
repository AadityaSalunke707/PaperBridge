"use client";

import { useRef } from "react";
import type { ChangeEvent } from "react";

import { Camera, CircleExclamationPoint, Upload, X } from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { DocumentActionCard } from "@/components/capture/document-action-card";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { PatientSessionNotice } from "@/components/capture/patient-session-notice";
import { SelectedDocumentsPreview } from "@/components/capture/selected-documents-preview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useDocumentSelection } from "@/hooks/use-document-selection";
import { IMPORT_ACCEPT, SCAN_ACCEPT, SUPPORTED_TYPES_LABEL } from "@/lib/document-selection";
import type { OnFilesSelected } from "@/types/documents";

/**
 * Mobile start screen. One patient session; scan or import documents.
 * Selecting Scan or Import IS the start action. No OCR, upload, patient
 * matching, or approval here. Selected files are in memory only.
 */
export function StartPatientScreen({
  onFilesSelected,
}: {
  /** Integration boundary: called with (files, source). */
  onFilesSelected?: OnFilesSelected;
}) {
  const scanInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const {
    documents,
    rejectedFileNames,
    addFiles,
    removeDocument,
    clearRejectedFiles,
  } = useDocumentSelection(onFilesSelected);

  const openScanPicker = () => scanInputRef.current?.click();
  const openImportPicker = () => importInputRef.current?.click();

  // Read files, then reset so picking the same file again still fires.
  const handleScanChange = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(filesFrom(event), "camera");
    event.target.value = "";
  };

  const handleImportChange = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(filesFrom(event), "import");
    event.target.value = "";
  };

  const hasDocuments = documents.length > 0;

  return (
    <MobilePageShell>
      <header className="flex items-center gap-3">
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">
          PaperBridge
        </span>
      </header>

      <section className="mt-8" aria-labelledby="start-heading">
        <p className="text-xs font-semibold tracking-wide text-text-secondary">
          NEW PATIENT SESSION
        </p>
        <h1
          id="start-heading"
          className="mt-2 text-[32px] font-bold leading-[1.15] tracking-tight text-text-primary"
        >
          Less typing.
          <br />
          More time.
        </h1>
        <p className="mt-3 max-w-prose text-base leading-relaxed text-text-secondary">
          Scan or import documents for one patient. Review the information
          before you approve it.
        </p>
      </section>

      {!hasDocuments && (
        <div className="mt-6 flex flex-col gap-3">
          <DocumentActionCard
            title="Scan a document"
            supportingText="Use your phone camera"
            icon={<Camera className="size-6" />}
            onClick={openScanPicker}
            recommended
          />
          <DocumentActionCard
            title="Import documents"
            supportingText="Choose images or PDF files"
            icon={<Upload className="size-6" />}
            onClick={openImportPicker}
          />
        </div>
      )}

      {rejectedFileNames.length > 0 && (
        <Alert
          role="alert"
          className="mt-4 rounded-xl border-warning-border bg-warning-background text-warning-text"
        >
          <CircleExclamationPoint aria-hidden="true" className="size-5" />
          <AlertTitle className="text-warning-text">
            Some files weren&rsquo;t added
          </AlertTitle>
          <AlertDescription className="text-warning-text">
            <span className="block">
              Supported formats are {SUPPORTED_TYPES_LABEL}. Unsupported files
              were skipped; valid files were kept.
            </span>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {rejectedFileNames.map((name, index) => (
                <li key={`${name}-${index}`} className="break-words">
                  {name}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={clearRejectedFiles}
              className="mt-2 inline-flex min-h-12 items-center gap-1 rounded-lg px-2 text-sm font-medium underline underline-offset-2 hover:bg-warning-border/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden="true" className="size-4" />
              Dismiss
            </button>
          </AlertDescription>
        </Alert>
      )}

      <PatientSessionNotice className="mt-6" />

      {hasDocuments && (
        <SelectedDocumentsPreview
          documents={documents}
          onRemove={removeDocument}
          onAddScan={openScanPicker}
          onAddImport={openImportPicker}
          className="mt-6"
        />
      )}

      <p className="mt-4 text-center text-sm leading-relaxed text-text-secondary">
        You stay in control. Review and approve before copying.
      </p>

      {/* Hidden browser-native inputs; real buttons trigger them. */}
      <input
        ref={scanInputRef}
        type="file"
        accept={SCAN_ACCEPT}
        capture="environment"
        aria-label="Take a photo of a document"
        className="sr-only"
        tabIndex={-1}
        onChange={handleScanChange}
      />
      <input
        ref={importInputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        multiple
        aria-label="Import documents: images or PDF files"
        className="sr-only"
        tabIndex={-1}
        onChange={handleImportChange}
      />
    </MobilePageShell>
  );
}

function filesFrom(event: ChangeEvent<HTMLInputElement>): File[] | null {
  return event.target.files ? Array.from(event.target.files) : null;
}
