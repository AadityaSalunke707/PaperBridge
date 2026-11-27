"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useRouter } from "next/navigation";
import { CircleCheck, Copy, TriangleAlert } from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { ReviewField } from "@/components/review/review-field";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import {
  allReviewFields,
  applyConfirm,
  applyReset,
  applyTyping,
  buildSummaryText,
  countOpen,
  type EditMap,
} from "@/lib/review-state";
import type { ReviewData, VerifiedField } from "@/types/extraction";

/**
 * Review screen. Every extracted value is editable. Unsure/empty fields
 * are red until the reviewer corrects or confirms them; approval stays
 * disabled while any red field remains. Nothing is saved or uploaded.
 */
export function ReviewScreen() {
  const router = useRouter();
  const { review } = usePatientSession();

  // No data (page refreshed / opened directly): go back, don't crash.
  useEffect(() => {
    if (!review) router.replace("/documents");
  }, [review, router]);

  if (!review) return null;
  return <ReviewBody data={review} />;
}

function ReviewBody({ data }: { data: ReviewData }) {
  const router = useRouter();
  const [edits, setEdits] = useState<EditMap>({});
  const [approved, setApproved] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const open = useMemo(() => countOpen(data, edits), [data, edits]);
  const total = useMemo(() => allReviewFields(data).length, [data]);
  const showDocument = data.documentCount > 1;

  const type = useCallback(
    (f: VerifiedField, v: string) => setEdits((e) => applyTyping(f, e, v)),
    [],
  );
  const confirm = useCallback(
    (f: VerifiedField) => setEdits((e) => applyConfirm(f, e)),
    [],
  );
  const reset = useCallback(
    (f: VerifiedField) => setEdits((e) => applyReset(f, e)),
    [],
  );

  const renderField = (f: VerifiedField) => (
    <ReviewField
      key={f.id}
      field={f}
      edit={edits[f.id]}
      showDocument={showDocument}
      onType={(v) => type(f, v)}
      onConfirm={() => confirm(f)}
      onReset={() => reset(f)}
    />
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText(data, edits));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <MobilePageShell className="pb-8">
      <header className="flex items-center gap-3">
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">
          PaperBridge
        </span>
      </header>

      {approved ? (
        <section aria-labelledby="approved-heading" className="mt-8">
          <h1
            id="approved-heading"
            className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
          >
            Approved
          </h1>
          <p className="mt-2 text-base text-text-secondary">
            Nothing has been saved or uploaded. Copy the reviewed summary
            below if you need it.
          </p>
          <pre className="mt-4 whitespace-pre-wrap break-words rounded-xl border border-border bg-surface p-3 text-sm text-text-primary">
            {buildSummaryText(data, edits)}
          </pre>
          <div aria-live="polite" className="mt-2 text-sm text-text-secondary">
            {copyState === "copied" && "Copied."}
            {copyState === "failed" && "Couldn’t copy. Select the text and copy it manually."}
          </div>
          <div className="mt-2 flex flex-col gap-2">
            <Button type="button" className="min-h-12 rounded-xl" onClick={copy}>
              <Copy aria-hidden /> Copy summary
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-12 rounded-xl"
              onClick={() => setApproved(false)}
            >
              Back to review
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-12 rounded-xl"
              onClick={() => router.push("/documents")}
            >
              Back to documents
            </Button>
          </div>
        </section>
      ) : (
        <>
          <section aria-labelledby="review-heading" className="mt-8">
            <h1
              id="review-heading"
              className="text-[28px] font-bold leading-[1.15] tracking-tight text-text-primary"
            >
              Review the results
            </h1>
            <p className="mt-2 text-base leading-relaxed text-text-secondary">
              Check every value against the original. You can edit anything.
              Red fields need your decision before you can approve.
            </p>

            <div
              aria-live="polite"
              className={
                open > 0
                  ? "mt-4 flex items-center gap-2 rounded-xl bg-danger-background px-3 py-2 text-sm font-medium text-danger-text"
                  : "mt-4 flex items-center gap-2 rounded-xl bg-success-background px-3 py-2 text-sm font-medium text-success-text"
              }
            >
              {open > 0 ? (
                <TriangleAlert aria-hidden className="size-4" />
              ) : (
                <CircleCheck aria-hidden className="size-4" />
              )}
              {open > 0
                ? `${open} of ${total} ${open === 1 ? "field needs" : "fields need"} your review`
                : "All fields checked"}
            </div>

            {data.flags.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-text-secondary">
                {data.flags.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            )}
          </section>

          <Section title="Diagnoses">{data.diagnoses.map(renderField)}</Section>
          <Section title="Allergies">{data.allergies.map(renderField)}</Section>
          <Section title="Medications">
            {data.medications.map((m, i) => (
              <fieldset
                key={m.id}
                className="flex flex-col gap-2 rounded-2xl border border-border-strong p-2"
              >
                <legend className="px-1 text-sm font-medium text-text-secondary">
                  Medication {i + 1}
                </legend>
                {[m.substance, m.strength, m.schedule].map(renderField)}
              </fieldset>
            ))}
          </Section>

          <div className="mt-8 flex flex-col gap-2">
            <Button
              type="button"
              className="min-h-12 rounded-xl"
              disabled={open > 0}
              onClick={() => setApproved(true)}
            >
              Approve
            </Button>
            {open > 0 && (
              <p className="text-center text-sm text-text-secondary">
                Resolve the red fields to approve.
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              className="min-h-12 rounded-xl"
              onClick={() => router.push("/documents")}
            >
              Back to documents
            </Button>
          </div>
        </>
      )}
    </MobilePageShell>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}
