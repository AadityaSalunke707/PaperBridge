"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";

import {
  ArrowLeft,
  Camera,
  Eye,
  FileText,
  Trash,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { InvalidFilesAlert } from "@/components/capture/invalid-files-alert";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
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
  camera: "Camera",
  import: "Imported",
};

/**
 * Mobile document-collection view ("Your documents"). Selected files
 * for one patient; append via scan/import; image preview in a dialog;
 * PDF "Open PDF"; remove; back preserves selection; "Extract
 * information" is disabled (not connected). No OCR, no fake data, no
 * page counts, no invented dates/patient names. In-memory only.
 */
export function DocumentCollection() {
  const router = useRouter();
  const scanInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const {
    documents,
    rejectedFileNames,
    addFiles,
    removeDocument,
    clearRejectedFiles,
  } = usePatientSession();

  const previewDoc =
    documents.find((doc) => doc.id === previewId) ?? null;

  const openScanPicker = () => scanInputRef.current?.click();
  const openImportPicker = () => importInputRef.current?.click();

  const handleAdd = (
    event: ChangeEvent<HTMLInputElement>,
    source: DocumentSource,
  ) => {
    const files = event.target.files ? Array.from(event.target.files) : null;
    addFiles(files, source); // appends; never replaces
    event.target.value = "";
  };

  const count = documents.length;

  // Start extraction through the session; prevent duplicate submissions.
  const extractingRef = useRef(false);
  const startExtraction = () => {
    if (count === 0 || extractingRef.current) return;
    extractingRef.current = true;
    router.push("/extracting"); // documents preserved in shared session
    // allow again if navigating back; reset on unmount not needed
  };

  return (
    <MobilePageShell>
      {/* Header: back + branding. */}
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

      <section className="mt-6" aria-labelledby="documents-heading">
        <h1
          id="documents-heading"
          className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
        >
          Your documents
        </h1>
        <p className="mt-2 text-base leading-relaxed text-text-secondary">
          Check your documents before extraction.
        </p>
        <p className="mt-2 text-sm text-text-secondary" aria-live="polite">
          {count} {count === 1 ? "document" : "documents"} selected
        </p>
      </section>

      <InvalidFilesAlert
        fileNames={rejectedFileNames}
        onDismiss={clearRejectedFiles}
        className="mt-4"
      />

      {count === 0 ? (
        <p className="mt-6 text-base leading-relaxed text-text-secondary">
          No documents yet. Scan or import a document to get started.
        </p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {documents.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              onPreview={() => setPreviewId(doc.id)}
              onRemove={() => removeDocument(doc.id)}
            />
          ))}
        </ul>
      )}

      {/* Collection actions — append to current collection. */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          onClick={openScanPicker}
          className="min-h-12 rounded-xl"
        >
          <Camera aria-hidden="true" className="size-4" />
          Scan another document
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={openImportPicker}
          className="min-h-12 rounded-xl"
        >
          <Upload aria-hidden="true" className="size-4" />
          Import more documents
        </Button>
      </div>

      {/* Hidden browser-native inputs; append to current collection. */}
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

      {/* Main bottom action — starts extraction; needs ≥1 document. */}
      <div className="sticky bottom-0 mt-auto bg-background pt-4 pb-[env(safe-area-inset-bottom)]">
        <Button
          type="button"
          disabled={count === 0}
          aria-disabled={count === 0}
          onClick={startExtraction}
          className="min-h-12 w-full rounded-xl"
        >
          Extract information
        </Button>
      </div>

      {/* Image preview dialog — closing keeps the selection. */}
      <Dialog
        open={previewDoc !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewId(null);
        }}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="break-words">
              {previewDoc?.name ?? ""}
            </DialogTitle>
          </DialogHeader>
          {previewDoc?.previewUrl && (
            // Temporary object URL; not a remote/optimised image. alt provided.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewDoc.previewUrl}
              alt={`Preview of ${previewDoc.name}`}
              className="max-h-[70dvh] w-full rounded-xl object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </MobilePageShell>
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
    <li className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-[0_4px_16px_rgba(20,36,58,0.04)]">
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-soft text-primary">
        {image && doc.previewUrl ? (
          // Temporary object URL; not a remote/optimised image. alt provided.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={doc.previewUrl}
            alt={`Preview of ${doc.name}`}
            className="size-full object-cover"
          />
        ) : (
          <FileText aria-hidden="true" className="size-6" />
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          className="truncate text-sm font-semibold text-text-primary"
          title={doc.name}
        >
          {doc.name}
        </span>
        <span className="text-xs text-text-secondary">
          Source: {SOURCE_LABEL[doc.source]}
        </span>
        <span className="text-xs text-text-secondary">
          {formatFileSize(doc.file.size)}
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-1">
        {image ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onPreview}
            aria-label={`Preview ${doc.name}`}
            className="size-12 rounded-xl"
          >
            <Eye aria-hidden="true" className="size-5" />
          </Button>
        ) : (
          <a
            href={doc.previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open PDF ${doc.name}`}
            className="inline-flex min-h-12 items-center rounded-xl px-3 text-sm font-medium text-primary hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open PDF
          </a>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={`Remove ${doc.name}`}
          className="size-12 rounded-xl text-text-muted hover:bg-danger-background hover:text-danger-text"
        >
          <Trash aria-hidden="true" className="size-5" />
        </Button>
      </span>
    </li>
  );
}
