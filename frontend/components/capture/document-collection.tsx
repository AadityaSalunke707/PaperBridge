"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";

import {
  ArrowLeft,
  Camera,
  Eye,
  FileText,
  Trash,
  Undo2,
  Upload,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { InvalidFilesAlert } from "@/components/capture/invalid-files-alert";
import { DocumentScanner } from "@/components/capture/document-scanner";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import { autoCropDocument, type AutoCropResult } from "@/lib/document-crop";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  IMPORT_ACCEPT,
  SCAN_ACCEPT,
  formatFileSize,
  isImageDocument,
} from "@/lib/document-selection";
import type { DocumentSource, SelectedDocument } from "@/types/documents";

const SOURCE_LABEL: Record<DocumentSource, string> = {
  // Can't establish actual camera capture vs file choice; say "Scan".
  camera: "Added via Scan",
  import: "Added via Import",
};

/** Brief undo window (ms). File + object URL retained until it expires. */
const UNDO_MS = 6000;

/**
 * Mobile document-collection view. Distinct empty vs populated states;
 * append-only scan/import; two-line names + full name in preview;
 * accessible icon-only Preview for images and PDFs; 44–48px targets;
 * removable with brief Undo (URL retained until Undo expires); no
 * invented dates/patient names/page counts; in-memory only. Backend
 * and extraction behaviour unchanged.
 */
export function DocumentCollection() {
  const router = useRouter();
  const pathname = usePathname();
  const scanInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [preparingFiles, setPreparingFiles] = useState(false);
  const [cropNotice, setCropNotice] = useState<string | null>(null);

  const {
    documents,
    rejectedFileNames,
    addFiles,
    removeDocument,
    restoreDocument,
    revokeDocument,
    clearRejectedFiles,
  } = usePatientSession();

  const previewDoc = documents.find((doc) => doc.id === previewId) ?? null;

  // Undo state (removal recoverable; retain file + URL until it expires).
  const [undoDoc, setUndoDoc] = useState<SelectedDocument | null>(null);
  const undoDocRef = useRef<SelectedDocument | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const preparingFilesRef = useRef(false);
  const extractingRef = useRef(false);

  // With Cache Components this page is hidden (Activity), not unmounted, when
  // navigating to /extracting. Effects re-run when it becomes visible again,
  // so always release the navigation lock here; otherwise a second
  // "Extract info" tap is ignored.
  useEffect(() => {
    extractingRef.current = false;
  }, [pathname]);

  const openScanPicker = () => setScannerOpen(true); // custom scanner
  const openImportPicker = () => importInputRef.current?.click();

  const handleAdd = async (
    event: ChangeEvent<HTMLInputElement>,
    source: DocumentSource,
  ) => {
    const files = event.target.files ? Array.from(event.target.files) : null;
    event.target.value = "";
    if (!files?.length || preparingFilesRef.current) return;

    preparingFilesRef.current = true;
    setPreparingFiles(true);
    try {
      const results: AutoCropResult[] = [];
      for (const file of files) {
        results.push(await autoCropDocument(file));
      }
      addFiles(results.map((result) => result.file), source);
      setCropNotice(cropNoticeFor(results));
    } finally {
      preparingFilesRef.current = false;
      setPreparingFiles(false);
    }
  };

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const removeWithUndo = (id: string) => {
    const removed = removeDocument(id);
    if (!removed) return;

    // Close preview if it was showing the removed doc; keep selection.
    setPreviewId((current) => (current === id ? null : current));

    // Expire any previous undo (revoke its retained URL).
    clearUndoTimer();
    if (undoDocRef.current) revokeDocument(undoDocRef.current);

    undoDocRef.current = removed; // retain file + object URL for Undo
    setUndoDoc(removed);
    undoTimerRef.current = setTimeout(() => {
      revokeDocument(undoDocRef.current); // revoke after Undo expires
      undoDocRef.current = null;
      undoTimerRef.current = null;
      setUndoDoc(null);
    }, UNDO_MS);
  };

  const undoRemove = () => {
    clearUndoTimer();
    const doc = undoDocRef.current;
    if (doc) restoreDocument(doc); // object URL still valid
    undoDocRef.current = null;
    setUndoDoc(null);
  };

  // Clean up timer + retained URL on unmount.
  useEffect(() => {
    return () => {
      clearUndoTimer();
      if (undoDocRef.current) revokeDocument(undoDocRef.current);
      undoDocRef.current = null;
    };
  }, [clearUndoTimer, revokeDocument]);

  const count = documents.length;

  // New session: drop notices/preview left over from the previous patient
  // (adjusting state during render, per React's "derive state" pattern).
  if (count === 0 && (cropNotice !== null || previewId !== null)) {
    setCropNotice(null);
    setPreviewId(null);
  }

  // Prevent a cached documents route from keeping its navigation lock.
  const startExtraction = () => {
    if (count === 0 || extractingRef.current) return;
    extractingRef.current = true;
    router.push("/extracting"); // documents preserved in shared session
  };

  if (scannerOpen) {
    return (
      <DocumentScanner
        onAccepted={(result) => {
          addFiles([result.file], "camera");
          setCropNotice(cropNoticeFor([result]));
        }}
        onClose={() => setScannerOpen(false)}
        onImportFallback={() => { setScannerOpen(false); openImportPicker(); }}
      />
    );
  }

  return (
    <MobilePageShell>
      <header className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => router.back()}
          aria-label="Back"
          className="size-12 shrink-0 rounded-xl"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Button>
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">
          PaperBridge
        </span>
      </header>

      {count === 0 ? (
        <EmptyState
          onScan={openScanPicker}
          onImport={openImportPicker}
          disabled={preparingFiles}
        />
      ) : (
        <PopulatedState
          count={count}
          documents={documents}
          disabled={preparingFiles}
          onPreview={(id) => setPreviewId(id)}
          onRemove={removeWithUndo}
          onScanAnother={openScanPicker}
          onImportMore={openImportPicker}
          onExtract={startExtraction}
        />
      )}

      {preparingFiles && (
        <p role="status" className="mt-4 text-center text-sm text-text-secondary">
          Checking image edges…
        </p>
      )}
      {cropNotice && (
        <p role="status" className="mt-4 rounded-xl bg-surface-subtle px-3 py-2 text-sm text-text-secondary">
          {cropNotice}
        </p>
      )}

      <InvalidFilesAlert
        fileNames={rejectedFileNames}
        onDismiss={clearRejectedFiles}
        className="mt-4"
      />

      {/* Brief Undo for removal. */}
      {undoDoc && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3"
        >
          <p className="min-w-0 flex-1 break-words text-sm text-text-primary">
            Removed <span className="font-medium">{undoDoc.name}</span>. You can undo this removal.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={undoRemove}
            aria-label={`Undo remove ${undoDoc.name}`}
            className="min-h-12 shrink-0 rounded-xl"
          >
            <Undo2 aria-hidden="true" className="size-4" />
            Undo
          </Button>
        </div>
      )}

      {/* Hidden browser-native inputs; append; cancel = no-op. */}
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

      {/* Preview dialog — closing keeps the selection. */}
      <Dialog
        open={previewDoc !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewId(null);
        }}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="break-words pr-11">
              {previewDoc?.name ?? ""}
            </DialogTitle>
          </DialogHeader>
          {previewDoc && <PreviewBody doc={previewDoc} />}
        </DialogContent>
      </Dialog>
    </MobilePageShell>
  );
}

function cropNoticeFor(results: AutoCropResult[]): string | null {
  const images = results.filter((result) => result.status !== "not-image");
  if (images.length === 0) return null;
  if (images.every((result) => result.status === "cropped")) {
    return "Page edges detected. Images were cropped automatically.";
  }
  if (images.some((result) => result.status === "failed")) {
    return "Some images could not be cropped, so their original files were kept.";
  }
  if (images.some((result) => result.status === "not-detected")) {
    return "Page corners were unclear for some images, so those original files were kept.";
  }
  return null;
}

function EmptyState({
  onScan,
  onImport,
  disabled,
}: {
  onScan: () => void;
  onImport: () => void;
  disabled: boolean;
}) {
  return (
    <section className="mt-6" aria-labelledby="documents-heading">
      <h1
        id="documents-heading"
        className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
      >
        Add your first document
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Scan or import letters for one patient.
      </p>
      <div className="mt-6 flex flex-col gap-3">
        <Button
          type="button"
          onClick={onScan}
          disabled={disabled}
          className="min-h-12 w-full rounded-xl"
        >
          <Camera aria-hidden="true" className="size-4" />
          Scan a document
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onImport}
          disabled={disabled}
          className="min-h-12 w-full rounded-xl"
        >
          <Upload aria-hidden="true" className="size-4" />
          Import documents
        </Button>
      </div>
    </section>
  );
}

function PopulatedState({
  count,
  documents,
  disabled,
  onPreview,
  onRemove,
  onScanAnother,
  onImportMore,
  onExtract,
}: {
  count: number;
  documents: SelectedDocument[];
  disabled: boolean;
  onPreview: (id: string) => void;
  onRemove: (id: string) => void;
  onScanAnother: () => void;
  onImportMore: () => void;
  onExtract: () => void;
}) {
  return (
    <section className="mt-6" aria-labelledby="documents-heading">
      <h1
        id="documents-heading"
        className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
      >
        Your documents
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Check that these documents belong to one patient.
      </p>
      <p className="mt-2 text-sm text-text-secondary" aria-live="polite">
        {count} {count === 1 ? "document" : "documents"}
      </p>

      <ul className="mt-4 flex flex-col gap-3">
        {documents.map((doc) => (
          <DocumentCard
            key={doc.id}
            doc={doc}
            onPreview={() => onPreview(doc.id)}
            onRemove={() => onRemove(doc.id)}
          />
        ))}
      </ul>

      {/* Secondary actions. */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          onClick={onScanAnother}
          disabled={disabled}
          className="min-h-12 rounded-xl"
        >
          <Camera aria-hidden="true" className="size-4" />
          Scan another document
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onImportMore}
          disabled={disabled}
          className="min-h-12 rounded-xl"
        >
          <Upload aria-hidden="true" className="size-4" />
          Import more documents
        </Button>
      </div>

      {/* Primary action in normal document flow; never covers a card. */}
      <div className="mt-6">
        <Button
          type="button"
          onClick={onExtract}
          disabled={disabled}
          className="min-h-12 w-full rounded-xl"
        >
          Extract information
        </Button>
      </div>
    </section>
  );
}

function DocumentCard({
  doc,
  onPreview,
  onRemove,
}: {
  doc: SelectedDocument;
  onPreview: () => void;
  onRemove: () => void;
}) {
  const image = isImageDocument(doc.mimeType, doc.name);

  return (
    <li className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-surface p-3">
      <button
        type="button"
        onClick={onPreview}
        aria-label={`Preview ${doc.name}`}
        className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-soft text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {image && doc.previewUrl ? (
          // Button names the preview; avoid repeating the filename.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={doc.previewUrl} alt="" className="size-full object-cover" />
        ) : (
          <FileText aria-hidden="true" className="size-6" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        {/* Full filename remains in the DOM and in title when visually clamped. */}
        <span className="line-clamp-2 [overflow-wrap:anywhere] text-sm font-semibold leading-snug text-text-primary" title={doc.name}>
          {doc.name}
        </span>
        <span className="mt-1 block break-words text-xs leading-snug text-text-secondary">
          {SOURCE_LABEL[doc.source]} · {formatFileSize(doc.file.size)}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onPreview}
          aria-label={`Preview ${doc.name}`}
          title="Preview document"
          className="size-11 rounded-xl bg-primary-soft text-primary hover:bg-primary-soft/80"
        >
          <Eye aria-hidden="true" className="size-5" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onRemove}
          aria-label={`Remove document ${doc.name}`}
          title="Remove document"
          className="size-11 rounded-xl border-transparent bg-danger-background text-danger-text hover:bg-danger-text hover:text-white"
        >
          <Trash aria-hidden="true" className="size-5" />
        </Button>
      </div>
    </li>
  );
}

function PreviewBody({ doc }: { doc: SelectedDocument }) {
  const image = isImageDocument(doc.mimeType, doc.name);

  if (image && doc.previewUrl) {
    return (
      // Temporary object URL; not a remote/optimised image. alt provided.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={doc.previewUrl}
        alt={`Preview of ${doc.name}`}
        className="max-h-[70dvh] w-full rounded-xl object-contain"
      />
    );
  }

  // PDF: no PDF-rendering library; consistent preview + Open PDF.
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-subtle p-6 text-center">
      <FileText aria-hidden="true" className="size-10 text-primary" />
      <p className="break-words text-sm text-text-secondary">
        PDF preview isn&rsquo;t shown inline.
      </p>
      <a
        href={doc.previewUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open PDF ${doc.name}`}
        className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-text hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Open PDF
      </a>
    </div>
  );
}
