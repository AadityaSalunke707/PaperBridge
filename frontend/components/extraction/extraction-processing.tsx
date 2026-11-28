"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useRouter } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { DocumentProcessingIllustration } from "@/components/extraction/document-processing-illustration";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import {
  createBackendExtractionAdapter,
  type ExtractionAdapter,
  type ExtractionProgress,
  type ExtractionResponse,
} from "@/lib/extraction-adapter";
import { ExtractionResults } from "@/components/extraction/extraction-results";

/**
 * Extraction waiting screen. The session owns the attempt across navigation;
 * the review replaces this screen as soon as results are ready.
 */
export function ExtractionProcessing({
  adapter,
  onComplete,
}: {
  /** Backend integration point. Defaults to labelled demo mode. */
  adapter?: ExtractionAdapter;
  /** Called with the actual extraction response on success. */
  onComplete?: (response: ExtractionResponse) => void;
}) {
  const router = useRouter();
  const { documents, clinical, extractionAttempt, startExtraction, sessionEnding } = usePatientSession();

  const defaultAdapter = useMemo(() => createBackendExtractionAdapter(), []);
  const resolvedAdapter: ExtractionAdapter = adapter ?? defaultAdapter;

  useEffect(() => {
    if (!clinical && documents.length) startExtraction(resolvedAdapter, onComplete);
  }, [startExtraction, resolvedAdapter, onComplete, clinical, documents.length]);

  const startNewAttempt = useCallback(() => {
    startExtraction(resolvedAdapter, onComplete, true);
  }, [startExtraction, resolvedAdapter, onComplete]);

  const backToDocuments = useCallback(() => {
    // The request and selection remain in the session across navigation.
    router.push("/documents");
  }, [router]);

  // results screen (replaces placeholder) — rendered before shell return
  if (clinical) {
    return (
      <ExtractionResults
        response={clinical.response}
        documents={documents}
        onBackToDocuments={backToDocuments}
        onRetry={startNewAttempt}
      />
    );
  }

  if (documents.length === 0) {
    if (sessionEnding) return null; // Finish session: heading back to the start page
    return <MobilePageShell><header className="flex items-center gap-3"><PaperBridgeLogo /><span className="text-xl font-semibold">PaperBridge</span></header><h1 className="mt-8 text-2xl font-bold">Session unavailable</h1><p className="mt-3 text-base">This temporary session is no longer available. Start a new patient session.</p><Button className="mt-6 min-h-12" onClick={() => router.replace("/")}>Go to start</Button></MobilePageShell>;
  }

  return (
    <MobilePageShell>
      <header className="flex items-center gap-3">
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">
          PaperBridge
        </span>
      </header>

      <div className="mt-5">
        {extractionAttempt?.phase !== "error" && (
          <ProcessingView documents={documents} progress={extractionAttempt?.progress ?? null} attemptId={extractionAttempt?.id} />
        )}
        {extractionAttempt?.phase === "error" && (
          <ErrorView
            message={extractionAttempt.message}
            progress={extractionAttempt.progress}
            onRetry={startNewAttempt}
            onBackToDocuments={backToDocuments}
          />
        )}
      </div>

      {extractionAttempt?.phase !== "error" && (
        <div className="mt-7 pb-8 text-center">
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 text-primary"
            onClick={backToDocuments}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to documents
          </Button>
          <p className="mt-1 text-xs text-text-muted">Processing may continue if you go back.</p>
        </div>
      )}

    </MobilePageShell>
  );
}

function ProcessingView({ documents, progress, attemptId }: {
  documents: { id: string; name: string }[];
  progress: ExtractionProgress[] | null;
  attemptId?: number;
}) {
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(true), 20000);
    return () => clearTimeout(timer);
  }, [attemptId]);

  return (
    <section aria-labelledby="processing-heading">
      <WorkflowIndicator />
      <div className="mt-4">
        <DocumentProcessingIllustration />
      </div>
      {documents.length === 1 && (
        <p className="mx-auto mt-2 max-w-sm break-all text-center text-sm text-text-secondary [overflow-wrap:anywhere] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
          {documents[0].name}
        </p>
      )}
      <h1
        id="processing-heading"
        className="mt-3 text-center text-[clamp(1.75rem,7vw,2rem)] font-bold leading-tight tracking-tight text-text-primary"
      >
        {documents.length === 1 ? "Reading your document" : "Reading your documents"}
      </h1>
      <p aria-live="polite" className="mx-auto mt-2 max-w-sm text-center text-base leading-relaxed text-text-secondary">
        {delayed
          ? "This is taking longer than usual. Please keep this page open."
          : "We’ll open your results automatically when they’re ready."}
      </p>
      {documents.length > 1 && progress && <DocumentProgressList progress={progress} />}
      {!delayed && <p className="mt-3 text-center text-sm text-text-secondary">Keep this page open.</p>}
      <p className="mt-4 text-center text-sm text-text-muted">Review and approve before copying.</p>
    </section>
  );
}

function WorkflowIndicator() {
  return (
    <ol aria-label="Workflow" className="flex items-start gap-1 text-center text-xs font-medium sm:text-sm">
      <li className="flex min-w-0 flex-1 flex-col items-center gap-1 text-success-text">
        <span className="flex size-6 items-center justify-center rounded-full bg-success-background">
          <Check aria-hidden="true" className="size-4" />
        </span>
        <span>Documents <span className="sr-only">completed</span></span>
      </li>
      <li aria-hidden="true" className="mt-3 h-px min-w-2 flex-1 bg-border-strong" />
      <li aria-current="step" className="flex min-w-0 flex-1 flex-col items-center gap-1 text-primary">
        <span className="size-6 rounded-full border-[6px] border-primary bg-surface" />
        <span>Extracting <span className="sr-only">current step</span></span>
      </li>
      <li aria-hidden="true" className="mt-3 h-px min-w-2 flex-1 bg-border-strong" />
      <li className="flex min-w-0 flex-1 flex-col items-center gap-1 text-text-muted">
        <span className="flex size-6 items-center justify-center rounded-full border border-border-strong bg-surface">3</span>
        <span>Review <span className="sr-only">pending</span></span>
      </li>
    </ol>
  );
}

function ErrorView({
  message,
  progress,
  onRetry,
  onBackToDocuments,
}: {
  message: string;
  progress: ExtractionProgress[] | null;
  onRetry: () => void;
  onBackToDocuments: () => void;
}) {
  return (
    <section aria-labelledby="error-heading" role="alert">
      <h1
        id="error-heading"
        className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
      >
        We couldn&rsquo;t process your documents.
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        {message} Your selected files are still here. Try again, or return to
        your documents.
      </p>
        {progress && progress.length > 1 && <DocumentProgressList progress={progress} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-12 rounded-xl" onClick={onRetry}>
          Try again
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 text-primary"
          onClick={onBackToDocuments}
        >
          Back to documents
        </Button>
      </div>
    </section>
  );
}

function DocumentProgressList({
  progress,
}: {
  progress: ExtractionProgress[];
}) {
  if (progress.length === 0) return null;

  const statusLabel: Record<ExtractionProgress["status"], string> = {
    queued: "Waiting",
    processing: "Reading",
    complete: "Done",
    failed: "Failed",
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-surface p-2">
      <ol className="flex flex-col gap-1" aria-label="Document progress">
        {progress.map((document) => (
          <li
            key={document.documentId}
            className="flex min-w-0 items-start justify-between gap-3 rounded-lg bg-surface-subtle px-3 py-2"
          >
            <span className="min-w-0 break-all text-sm text-text-secondary [overflow-wrap:anywhere] [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
              {document.documentName}
            </span>
            <span aria-live="polite" className="shrink-0 text-xs text-text-secondary">
              {statusLabel[document.status]}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
