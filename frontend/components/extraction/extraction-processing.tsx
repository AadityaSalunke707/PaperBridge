"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import type { ExtractionAdapter, ExtractionResponse } from "@/lib/extraction-adapter";
import { httpExtractionAdapter } from "@/lib/http-extraction-adapter";
import type { ReviewData } from "@/types/extraction";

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
  const { documents, setReview } = usePatientSession();

  const resolvedAdapter: ExtractionAdapter = adapter ?? httpExtractionAdapter;

  const [phase, setPhase] = useState<Phase>("processing");

  // Attempt tracking: no duplicate submissions; ignore late/abandoned.
  const attemptSeqRef = useRef(0);
  const activeAttemptRef = useRef<number | null>(null);
  const startedRef = useRef(false);
  const mountedRef = useRef(true);

  // Latest values in refs; extraction starts exactly once. Refs are
  // synced in effects (never assigned during render).
  const adapterRef = useRef(resolvedAdapter);
  const documentsRef = useRef(documents);
  const onCompleteRef = useRef(onComplete);
  const setReviewRef = useRef(setReview);
  const routerRef = useRef(router);

  useEffect(() => { adapterRef.current = resolvedAdapter; }, [resolvedAdapter]);
  useEffect(() => { documentsRef.current = documents; }, [documents]);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => { setReviewRef.current = setReview; }, [setReview]);
  useEffect(() => { routerRef.current = router; }, [router]);

  const start = useCallback(async (attemptId: number) => {
    if (activeAttemptRef.current !== null) return; // no duplicate submissions
    activeAttemptRef.current = attemptId;
    setPhase("processing");

    try {
      const outcome = await adapterRef.current.extract(documentsRef.current);

      // Ignore late responses from an abandoned/superseded attempt.
      if (!mountedRef.current || attemptSeqRef.current !== attemptId) return;

      if (outcome.status === "success") {
        onCompleteRef.current?.(outcome.response);
        // Hand verified data to the review screen (memory only).
        setReviewRef.current(outcome.response as ReviewData);
        setPhase("success");
        routerRef.current.replace("/review");
      } else {
        setPhase("error"); // single honest failure; no partial success
      }
    } catch {
      if (!mountedRef.current || attemptSeqRef.current !== attemptId) return;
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

  // Start extraction once.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void start(++attemptSeqRef.current);
  }, [start]);

  const startNewAttempt = useCallback(() => {
    if (activeAttemptRef.current !== null) return; // no duplicate submissions
    void start(++attemptSeqRef.current);
  }, [start]);

  const backToDocuments = useCallback(() => {
    // Returning doesn't necessarily stop server processing; late
    // responses are ignored. Selection preserved in the session.
    router.push("/documents");
  }, [router]);

  const count = documents.length;

  return (
    <MobilePageShell>
      <header className="flex items-center gap-3">
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">
          PaperBridge
        </span>
      </header>

      {/* Live region announces status; keyboard focus isn't moved. */}
      <div aria-live="polite" aria-atomic="true" className="mt-8">
        {phase === "processing" && <ProcessingView count={count} documents={documents} />}
        {phase === "success" && <SuccessView />}
        {phase === "error" && (
          <ErrorView onRetry={startNewAttempt} onBackToDocuments={backToDocuments} />
        )}
      </div>

      {phase === "processing" && (
        <div className="mt-4">
          {/* Not "Cancel extraction": cancellation only if backend supports it. */}
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 w-full rounded-xl"
            onClick={backToDocuments}
          >
            Back to documents
          </Button>
          {!resolvedAdapter.supportsCancellation && (
            <p className="mt-2 text-center text-sm text-text-secondary">
              Returning doesn&rsquo;t necessarily stop processing on the server.
            </p>
          )}
        </div>
      )}

      {/* Error already renders its own "Back to documents". */}
      {phase === "success" && (
        <Button
          type="button"
          variant="outline"
          className="mt-4 min-h-12 w-full rounded-xl"
          onClick={backToDocuments}
        >
          Back to documents
        </Button>
      )}
    </MobilePageShell>
  );
}

function ProcessingView({
  count,
  documents,
}: {
  count: number;
  documents: { id: string; name: string }[];
}) {
  return (
    <section aria-labelledby="processing-heading">
      <Spinner />
      <h1
        id="processing-heading"
        className="mt-4 text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
      >
        Reading your documents
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        We&rsquo;re preparing the information for your review.
      </p>

      <p className="mt-4 text-sm text-text-secondary">
        {count} {count === 1 ? "document" : "documents"}
      </p>

      <ul className="mt-3 flex flex-col gap-2">
        {documents.map((doc) => (
          <li
            key={doc.id}
            className="truncate rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            title={doc.name}
          >
            {doc.name}
          </li>
        ))}
      </ul>

      <p className="mt-6 text-sm leading-relaxed text-text-secondary">
        You&rsquo;ll review and approve the results before copying.
      </p>
    </section>
  );
}

function SuccessView() {
  return (
    <section aria-labelledby="success-heading">
      <h1
        id="success-heading"
        className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
      >
        Extraction complete
      </h1>
      <p className="mt-2 text-base leading-relaxed text-text-secondary">
        Opening the review screen. Nothing has been approved or saved.
      </p>
    </section>
  );
}

function ErrorView({
  onRetry,
  onBackToDocuments,
}: {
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
        Your selected files are still here. Try again, or return to your documents.
      </p>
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

function Spinner() {
  return (
    <span
      role="status"
      aria-label="Loading"
      className="inline-block size-8 animate-spin rounded-full border-[3px] border-primary-soft border-t-primary motion-reduce:animate-none"
    />
  );
}
