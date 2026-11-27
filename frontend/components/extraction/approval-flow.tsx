"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ClipboardCopy, FileText, TriangleAlert } from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { SourcePreview } from "@/components/extraction/source-preview";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatFinalText } from "@/lib/approval-output";
import type { DocumentSummary } from "@/lib/extraction-results";
import type { ReviewDraft } from "@/lib/review-draft";

type Screen = "review" | "check" | "approved" | "changes";

export function ApprovalFlow({
  screen, setScreen, draft, documents, onReview, previewDoc, onViewSource, onClosePreview,
}: {
  screen: Exclude<Screen, "review">;
  setScreen: (screen: Screen) => void;
  draft: ReviewDraft;
  documents: DocumentSummary[];
  onReview: (section?: string) => void;
  previewDoc: DocumentSummary | null;
  onViewSource: (doc: DocumentSummary) => void;
  onClosePreview: () => void;
}) {
  const router = useRouter();
  const { clinical, setConfirmed, clearApproval, approve, clearSession } = usePatientSession();
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const text = formatFinalText(draft);
  const approved = clinical && clinical.approval?.revision === clinical.revision ? clinical.approval : null;
  const shownScreen = screen === "approved" && !approved ? "check" : screen;
  const sources = new Set([
    ...draft.diagnoses.filter((item) => item.included).map((item) => item.source.documentId),
    ...draft.medications.filter((item) => item.included).map((item) => item.source.documentId),
  ]);
  const sourceCount = documents.filter((doc) => sources.has(doc.id)).length;

  const copy = async (value: string, message: string) => {
    // Recheck at the button action, not merely when rendering.
    if (!clinical?.approval || clinical.approval.revision !== clinical.revision || !value) {
      setFeedback("Approval is no longer available. Review and approve again.");
      return;
    }
    setFeedback("");
    setFallback("");
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(message);
    } catch {
      setFallback(value);
      setFeedback("Clipboard access failed. Select and copy the text below.");
    }
  };
  const finish = () => {
    setConfirmOpen(false);
    clearSession();
    router.replace("/");
  };
  const showDocuments = () => { setDocumentsOpen(true); };

  return (
    <MobilePageShell>
      <header className="flex items-center gap-3">
        <Button type="button" variant="ghost" size="icon" aria-label="Back" className="size-12 shrink-0 rounded-xl" onClick={() => {
          if (shownScreen === "check") onReview();
          else if (shownScreen === "changes") setScreen("check");
          else { clearApproval(); onReview(); }
        }}><ArrowLeft aria-hidden="true" className="size-5" /></Button>
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">PaperBridge</span>
      </header>

      {shownScreen === "check" && (
        <>
          <span className="mt-6 w-fit rounded-full bg-surface-subtle px-3 py-1 text-sm font-semibold text-text-secondary">Draft</span>
          <h1 className="mt-3 text-[28px] font-bold leading-tight text-text-primary">Ready to approve?</h1>
          <p className="mt-2 text-base text-text-secondary">Check the exact text before transfer.</p>
          <section className="mt-6 rounded-2xl bg-primary-soft p-4">
            <h2 className="text-lg font-semibold text-text-primary">Document summary</h2>
            <p className="mt-1 text-base text-text-secondary">{sourceCount} source {sourceCount === 1 ? "document" : "documents"}</p>
            <Button type="button" variant="outline" className="mt-3 min-h-12 rounded-xl" onClick={showDocuments}>View original documents</Button>
          </section>
          <h2 className="mt-7 text-lg font-semibold text-text-primary">Exact output</h2>
          <TextSection title="Diagnoses" text={text.diagnosesText} />
          <TextSection title="Medications" text={text.medicationsText} />
          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-base leading-relaxed">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" checked={clinical?.confirmed ?? false} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I reviewed all information against the original documents.</span>
          </label>
          <Button type="button" className="mt-6 min-h-12 w-full rounded-xl" disabled={!clinical?.confirmed || !text.combinedText} onClick={() => {
            if (approve()) { setScreen("approved"); window.scrollTo(0, 0); }
          }}>Approve final text</Button>
          {(!text.combinedText || !clinical?.confirmed) && <p className="mt-2 text-sm text-text-secondary">{!text.combinedText ? "No information is selected for transfer." : "Check the box to enable approval."}</p>}
          <Button type="button" variant="outline" className="mt-3 min-h-12 w-full rounded-xl" onClick={() => { clearApproval(); setScreen("changes"); window.scrollTo(0, 0); }}>Needs changes</Button>
        </>
      )}

      {shownScreen === "approved" && approved && (
        <>
          <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-success-background px-3 py-1 text-sm font-semibold text-success-text"><Check className="size-4" aria-hidden="true" />Approved</span>
          <h1 className="mt-3 text-[28px] font-bold text-text-primary">Ready to copy</h1>
          <p className="mt-2 text-base text-text-secondary">This exact version has been approved.</p>
          <p className="mt-3 text-base text-text-secondary">Revision {approved.revision} · Approved {new Date(approved.approvedAt).toLocaleString()}</p>
          <p className="mt-2 text-base text-text-secondary">Copies to this device’s clipboard.</p>
          <CopySection title="Diagnoses" text={approved.diagnosesText} onCopy={() => copy(approved.diagnosesText, "Diagnoses copied.")} />
          <CopySection title="Medications" text={approved.medicationsText} onCopy={() => copy(approved.medicationsText, "Medications copied.")} />
          <Button type="button" className="mt-6 min-h-12 w-full rounded-xl" onClick={() => copy(approved.combinedText, "Approved text copied.")}><ClipboardCopy className="size-5" aria-hidden="true" />Copy all</Button>
          <p role="status" aria-live="polite" className="mt-3 text-base text-text-secondary">{feedback}</p>
          {fallback && <div className="mt-3"><label htmlFor="copy-fallback" className="text-base font-medium">Select text to copy manually</label><textarea id="copy-fallback" readOnly value={fallback} onFocus={(event) => event.target.select()} className="mt-2 min-h-40 w-full rounded-xl border border-border bg-surface p-3 text-base whitespace-pre-wrap [overflow-wrap:anywhere]" /></div>}
          <Button type="button" variant="outline" className="mt-6 min-h-12 w-full rounded-xl" onClick={() => { clearApproval(); onReview(); }}>Edit and review again</Button>
          <p className="mt-2 text-sm text-text-secondary">Editing requires a new approval.</p>
          <ConfirmSession open={confirmOpen} onOpenChange={setConfirmOpen} onConfirm={finish} label="Finish session" />
        </>
      )}

      {shownScreen === "changes" && (
        <>
          <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-warning-background px-3 py-1 text-sm font-semibold text-warning-text"><TriangleAlert className="size-4" aria-hidden="true" />Not approved</span>
          <h1 className="mt-3 text-[28px] font-bold text-text-primary">What needs checking?</h1>
          <p className="mt-2 text-base text-text-secondary">Your draft is kept. Copy actions remain unavailable.</p>
          <nav className="mt-6 flex flex-col gap-3" aria-label="Areas to check">
            <NavigationCard title="Patient details" subtitle="Compare names and dates of birth" onClick={showDocuments} />
            <NavigationCard title="Clinical information" subtitle="Correct diagnoses or medications" onClick={() => onReview("diagnoses-heading")} />
            <NavigationCard title="Document quality" subtitle="View original documents" onClick={showDocuments} />
          </nav>
          <Button type="button" className="mt-7 min-h-12 w-full rounded-xl" onClick={() => onReview()}>Return to review</Button>
          <p className="mt-2 text-base text-text-secondary">Make corrections, then approve the updated text.</p>
          <div className="mt-8 border-t border-border pt-5"><ConfirmSession open={confirmOpen} onOpenChange={setConfirmOpen} onConfirm={finish} label="Discard session" /></div>
        </>
      )}

      <Dialog open={documentsOpen} onOpenChange={setDocumentsOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl">
          <DialogHeader><DialogTitle className="pr-11 text-lg">Original documents</DialogTitle></DialogHeader>
          {documents.length ? documents.map((doc) => <Button key={doc.id} type="button" variant="outline" className="min-h-12 w-full justify-start whitespace-normal break-all text-left" onClick={() => { setDocumentsOpen(false); onViewSource(doc); }}><FileText className="size-5 shrink-0" aria-hidden="true" />{doc.name}</Button>) : <p>No source documents available.</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={previewDoc !== null} onOpenChange={(open) => { if (!open) onClosePreview(); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl">
          <DialogHeader><DialogTitle className="break-words pr-11">{previewDoc?.name ?? ""}</DialogTitle></DialogHeader>
          {previewDoc && <SourcePreview doc={previewDoc} />}
        </DialogContent>
      </Dialog>
    </MobilePageShell>
  );
}

function TextSection({ title, text }: { title: string; text: string }) {
  return <section className="mt-4 min-w-0 rounded-2xl border border-border bg-surface p-4"><h3 className="text-lg font-semibold text-text-primary">{title}</h3><p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-base leading-relaxed text-text-primary">{text || "No information selected for this section."}</p></section>;
}

function CopySection({ title, text, onCopy }: { title: string; text: string; onCopy: () => void }) {
  return <section className="mt-5 min-w-0 rounded-2xl border border-border bg-surface p-4"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-base leading-relaxed">{text || "No information selected for this section."}</p>{text && <Button type="button" variant="outline" className="mt-4 min-h-12 rounded-xl" onClick={onCopy}><ClipboardCopy className="size-4" aria-hidden="true" />Copy {title.toLowerCase()}</Button>}</section>;
}

function NavigationCard({ title, subtitle, onClick }: { title: string; subtitle: string; onClick: () => void }) {
  return <Button type="button" variant="outline" className="h-auto min-h-16 w-full flex-col items-start gap-1 rounded-2xl bg-surface p-4 text-left whitespace-normal" onClick={onClick}><span className="text-base font-semibold">{title}</span><span className="text-sm text-text-secondary">{subtitle}</span></Button>;
}

function ConfirmSession({ open, onOpenChange, onConfirm, label }: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => void; label: string }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogTrigger render={<Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" />}>{label}</DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl">
      <DialogHeader><DialogTitle className="pr-11 text-lg">{label}?</DialogTitle></DialogHeader>
      <p className="text-base leading-relaxed">This clears the current temporary session on this device. Text already copied to the clipboard is not cleared automatically.</p>
      <div className="flex flex-col gap-2"><Button type="button" variant="outline" className="min-h-12" onClick={() => onOpenChange(false)}>Keep session</Button><Button type="button" className="min-h-12" onClick={onConfirm}>{label}</Button></div>
    </DialogContent>
  </Dialog>;
}
