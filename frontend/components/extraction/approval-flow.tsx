"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ClipboardCopy, FileText } from "lucide-react";

import { PaperBridgeLogo } from "@/components/brand/paperbridge-logo";
import { MobilePageShell } from "@/components/capture/mobile-page-shell";
import { SourcePreview } from "@/components/extraction/source-preview";
import { usePatientSession } from "@/components/session/patient-session-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { DocumentSummary } from "@/lib/extraction-results";

export function ApprovalFlow({
  documents, onReview, previewDoc, onViewSource, onClosePreview,
}: {
  documents: DocumentSummary[];
  onReview: (section?: string) => void;
  previewDoc: DocumentSummary | null;
  onViewSource: (doc: DocumentSummary) => void;
  onClosePreview: () => void;
}) {
  const router = useRouter();
  const { clinical, clearApproval, clearSession } = usePatientSession();
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const approved = clinical && clinical.approval?.revision === clinical.revision ? clinical.approval : null;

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
          clearApproval();
          onReview();
        }}><ArrowLeft aria-hidden="true" className="size-5" /></Button>
        <PaperBridgeLogo />
        <span className="text-[21px] font-semibold tracking-tight text-text-primary">PaperBridge</span>
      </header>

      {approved && (
        <>
          <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-success-background px-3 py-1 text-sm font-semibold text-success-text"><Check className="size-4" aria-hidden="true" />Approved</span>
          <h1 className="mt-3 text-[28px] font-bold text-text-primary">Ready to copy</h1>
          <p className="mt-2 text-base text-text-secondary">Copy-ready text generated from the included diagnoses and medications you approved.</p>
          <p className="mt-3 text-base text-text-secondary">Revision {approved.revision} · Approved {new Date(approved.approvedAt).toLocaleString()}</p>
          <p className="mt-2 text-base text-text-secondary">Copies to this device’s clipboard.</p>
          <Button type="button" variant="outline" className="mt-4 min-h-12 rounded-xl" onClick={showDocuments}>View original documents</Button>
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

function CopySection({ title, text, onCopy }: { title: string; text: string; onCopy: () => void }) {
  return <section className="mt-5 min-w-0 rounded-2xl border border-border bg-surface p-4"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] text-base leading-relaxed">{text || "No information selected for this section."}</p>{text && <Button type="button" variant="outline" className="mt-4 min-h-12 rounded-xl" onClick={onCopy}><ClipboardCopy className="size-4" aria-hidden="true" />Copy {title.toLowerCase()}</Button>}</section>;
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
