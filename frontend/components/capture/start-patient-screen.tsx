"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";

import { Camera, Upload } from "lucide-react";
import { useRouter } from "next/navigation";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { DocumentActionCard } from "@/components/capture/document-action-card";
import { DocumentScanner } from "@/components/capture/document-scanner";
import { InvalidFilesAlert } from "@/components/capture/invalid-files-alert";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { PatientSessionNotice } from "@/components/capture/patient-session-notice";
import { usePatientSession } from "@/components/session/patient-session-provider";
import {
  autoCropDocument,
  type AutoCropResult,
} from "@/lib/document-crop";
import { IMPORT_ACCEPT, SCAN_ACCEPT } from "@/lib/document-selection";
import type { DocumentSource, OnFilesSelected } from "@/types/documents";

/**
 * Mobile start screen. One patient session; scan or import documents.
 * Selecting Scan or Import IS the start action. After valid files are
 * added it goes to the "Your documents" collection. No OCR, upload,
 * patient matching, or approval. Files are in memory only. Design
 * unchanged. Selected files append to the shared session.
 */
export function StartPatientScreen({
  onFilesSelected,
}: {
  /** Integration boundary: called with (files, source). */
  onFilesSelected?: OnFilesSelected;
}) {
  const router = useRouter();
  const scanInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const addingFilesRef = useRef(false);

  const { addFiles, rejectedFileNames, clearRejectedFiles } =
    usePatientSession();

  const [scannerOpen, setScannerOpen] = useState(false);
  const [preparingFiles, setPreparingFiles] = useState(false);
  const openScanPicker = () => setScannerOpen(true); // custom scanner
  const openImportPicker = () => importInputRef.current?.click();

  // Read files, add to session, then reset so re-picking fires again.
  const handleAdd = async (
    event: ChangeEvent<HTMLInputElement>,
    source: DocumentSource,
  ) => {
    const files = event.target.files ? Array.from(event.target.files) : null;
    event.target.value = "";
    if (!files?.length || addingFilesRef.current) return;

    addingFilesRef.current = true;
    setPreparingFiles(true);
    try {
      const results: AutoCropResult[] = [];
      for (const file of files) {
        results.push(await autoCropDocument(file));
      }
      const { added } = addFiles(
        results.map((result) => result.file),
        source,
        true,
      );

      if (added.length > 0) {
        // Existing integration boundary (first task): valid files + source.
        onFilesSelected?.(added.map((doc) => doc.file), source);
        router.push("/documents");
      }
    } finally {
      addingFilesRef.current = false;
      setPreparingFiles(false);
    }
  };

  if (scannerOpen) {
    return (
      <DocumentScanner
        onAccepted={(result) => {
          const { added } = addFiles([result.file], "camera", true);
          if (added.length > 0) {
            onFilesSelected?.(added.map((doc) => doc.file), "camera");
            router.push("/documents");
          }
        }}
        onClose={() => setScannerOpen(false)}
        onImportFallback={() => { setScannerOpen(false); openImportPicker(); }}
      />
    );
  }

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

      <div className="mt-6 flex flex-col gap-3">
        <DocumentActionCard
          title="Scan a document"
          supportingText="Use your phone camera"
          icon={<Camera className="size-6" />}
          onClick={openScanPicker}
          disabled={preparingFiles}
          recommended
        />
        <DocumentActionCard
          title="Import documents"
          supportingText="Choose images or PDF files"
          icon={<Upload className="size-6" />}
          onClick={openImportPicker}
          disabled={preparingFiles}
        />
      </div>

      {preparingFiles && (
        <p role="status" className="mt-4 text-center text-sm text-text-secondary">
          Checking image edges…
        </p>
      )}

      <InvalidFilesAlert
        fileNames={rejectedFileNames}
        onDismiss={clearRejectedFiles}
        className="mt-4"
      />

      <PatientSessionNotice className="mt-6" />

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
        onChange={(event) => handleAdd(event, "camera")}
      />
      <input
        ref={importInputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        multiple
        aria-label="Import documents: images or PDF files"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => handleAdd(event, "import")}
      />
    </MobilePageShell>
  );
}
