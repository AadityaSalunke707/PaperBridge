"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, Eye } from "lucide-react";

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

type Phase = "processing" | "success" | "error";

/**
 * Extraction waiting screen. Starts extraction through a typed
 * `ExtractionAdapter`; honest single processing state (no invented
 * percentage/time/checks; per-document statuses only if the backend
 * provides them); prevents duplicate submissions; preserves selected
 * documents; ignores late responses from abandoned attempts; cleans up
 * on unmount. Not clinical review/approval.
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
  const { documents, clinical, setExtraction, sessionEnding } = usePatientSession();

  const defaultAdapter = useMemo(() => createBackendExtractionAdapter(), []);
  const resolvedAdapter: ExtractionAdapter = adapter ?? defaultAdapter;

  const [phase, setPhase] = useState<Phase>("processing");
  const [documentProgress, setDocumentProgress] = useState<ExtractionProgress[]>(
    () =>
      documents.map((document, index) => ({
        documentId: document.id,
        documentName: document.name,
        index: index + 1,
        total: documents.length,
        status: "queued",
      })),
  );
  const [errorMessage, setErrorMessage] = useState(
    "We couldn’t process your documents.",
  );

  // Attempt tracking: no duplicate submissions; ignore late/abandoned.
  const attemptSeqRef = useRef(0);
  const activeAttemptRef = useRef<number | null>(null);
  const startedDocumentKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  // Latest values in refs; extraction starts once per document set. Refs are
  // synced in effects (never assigned during render).
  const adapterRef = useRef(resolvedAdapter);
  const documentsRef = useRef(documents);
  const onCompleteRef = useRef(onComplete);
  const setExtractionRef = useRef(setExtraction);
  const documentKey = documents.map((document) => document.id).join("|");

  useEffect(() => { adapterRef.current = resolvedAdapter; }, [resolvedAdapter]);
  useEffect(() => { documentsRef.current = documents; }, [documents]);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => { setExtractionRef.current = setExtraction; }, [setExtraction]);

  const start = useCallback(async (attemptId: number) => {
    if (activeAttemptRef.current !== null) return; // no duplicate submissions
    activeAttemptRef.current = attemptId;
    setPhase("processing");
    setErrorMessage("We couldn’t process your documents.");
    setDocumentProgress(
      documentsRef.current.map((document, index, currentDocuments) => ({
        documentId: document.id,
        documentName: document.name,
        index: index + 1,
        total: currentDocuments.length,
        status: "queued",
      })),
    );

    try {
      const outcome = await adapterRef.current.extract(
        documentsRef.current,
        (progress) => {
          if (
            !mountedRef.current ||
            attemptSeqRef.current !== attemptId
          ) {
            return;
          }
          setDocumentProgress((current) =>
            current.map((document) =>
              document.documentId === progress.documentId
                ? progress
                : document,
            ),
          );
        },
      );

      // Ignore late responses from an abandoned/superseded attempt.
      if (!mountedRef.current || attemptSeqRef.current !== attemptId) return;

      if (outcome.status === "success") {
        onCompleteRef.current?.(outcome.response);
        setExtractionRef.current(outcome.response);
        setPhase("success");
      } else {
        setErrorMessage(outcome.message);
        setPhase("error"); // single honest failure; no partial success
      }
    } catch {
      if (!mountedRef.current || attemptSeqRef.current !== attemptId) return;
      setErrorMessage("Could not contact the extraction service. Try again.");
      setPhase("error"); // safe message; no raw error/patient data
    } finally {
      if (activeAttemptRef.current === attemptId) activeAttemptRef.current = null;
    }
  }, []);

  // Cleanup on unmount + cancellation (only if backend supports it).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAttemptRef.current = null;
      if (adapterRef.current.supportsCancellation) {
        // attempt id read at cleanup time; late responses are ignored.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        void adapterRef.current.cancel?.(String(attemptSeqRef.current));
      }
    };
  }, []);

  // Start once for each selected document set.
  useEffect(() => {
    if (
      clinical ||
      documents.length === 0 ||
      startedDocumentKeyRef.current === documentKey
    ) {
      return;
    }
    startedDocumentKeyRef.current = documentKey;
    void start(++attemptSeqRef.current);
  }, [start, clinical, documents.length, documentKey]);

  const startNewAttempt = useCallback(() => {
    if (activeAttemptRef.current !== null) return; // no duplicate submissions
    void start(++attemptSeqRef.current);
  }, [start]);

  const backToDocuments = useCallback(() => {
    // Returning doesn't necessarily stop server processing; late
    // responses are ignored. Selection preserved in the session.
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

      <div className="mt-5" aria-live={phase === "error" ? "polite" : undefined} aria-atomic={phase === "error" ? "true" : undefined}>
        {phase === "processing" && (
          <ProcessingView progress={documentProgress} />
        )}
        {phase === "error" && (
          <ErrorView
            message={errorMessage}
            progress={documentProgress}
            onRetry={startNewAttempt}
            onBackToDocuments={backToDocuments}
          />
        )}
      </div>

      {phase === "processing" && (
        <div className="mt-6">
          {/* Not "Cancel extraction": cancellation only if backend supports it. */}
          <Button
            type="button"
            variant="outline"
            className="min-h-12 w-full rounded-xl border-primary text-primary hover:border-primary-hover hover:bg-primary-soft hover:text-primary-hover"
            onClick={backToDocuments}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to documents
          </Button>
          <p className="mt-2 text-center text-sm text-text-secondary">
            Processing may continue if you go back.
          </p>
        </div>
      )}

    </MobilePageShell>
  );
}

function ProcessingView({ progress }: { progress: ExtractionProgress[] }) {
  const current = progress.find((document) => document.status === "processing");

  return (
    <section aria-labelledby="processing-heading">
      <WorkflowIndicator />
      <div className="mt-6 max-[380px]:mt-4">
        <DocumentProcessingIllustration />
      </div>
      <h1
        id="processing-heading"
        className="mt-5 text-center text-[clamp(1.75rem,7vw,2rem)] font-bold leading-tight tracking-tight text-text-primary max-[380px]:mt-3"
      >
        {current
          ? `Processing document ${current.index} of ${current.total}`
          : "Preparing your documents"}
      </h1>
      <p className="mx-auto mt-2 max-w-sm text-center text-base leading-relaxed text-text-secondary">
        {current
          ? `Now processing: ${current.documentName}`
          : "Preparing diagnoses and medications for your review."}
      </p>

      <DocumentProgressList progress={progress} />

      <p className="mt-4 text-sm leading-relaxed text-text-secondary">
        Keep this page open while processing.
      </p>
      <div className="mt-5 flex gap-3 rounded-2xl border border-border bg-surface-subtle p-4">
        <Eye aria-hidden="true" className="size-5 shrink-0 self-center text-primary" />
        <div>
          <h2 className="font-semibold text-text-primary">You stay in control</h2>
          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            Check and approve the extracted information before copying.
          </p>
        </div>
      </div>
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
  progress: ExtractionProgress[];
  onRetry: () => void;
  onBackToDocuments: () => void;
}) {
  return (
    <section aria-labelledby="error-heading">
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
        <DocumentProgressList progress={progress} initiallyOpen />
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-12 rounded-xl" onClick={onRetry}>
          Try again
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-12 rounded-xl"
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
  initiallyOpen = false,
}: {
  progress: ExtractionProgress[];
  initiallyOpen?: boolean;
}) {
  if (progress.length === 0) return null;

  const statusLabel: Record<ExtractionProgress["status"], string> = {
    queued: "Waiting",
    processing: "Processing now",
    complete: "Complete",
    failed: "Failed",
  };

  return (
    <details open={initiallyOpen} className="group mt-4 rounded-2xl border border-border bg-surface p-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1 text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
        Document progress ({progress.length})
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
      </summary>
      <ol className="mt-2 flex flex-col gap-2 border-t border-border pt-3" aria-label="Document processing order">
        {progress.map((document) => (
          <li
            key={document.documentId}
            className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-border bg-surface p-3"
          >
            <span className="min-w-0 break-words text-sm text-text-primary">
              {document.index}. {document.documentName}
            </span>
            <span className="shrink-0 text-xs text-text-secondary">
              {statusLabel[document.status]}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
