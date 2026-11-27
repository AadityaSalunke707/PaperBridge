import { FileText } from "lucide-react";
import { isImageDocument } from "@/lib/document-selection";
import type { DocumentSummary } from "@/lib/extraction-results";

/** Shared source preview for clinical review and final check. */
export function SourcePreview({ doc }: { doc: DocumentSummary }) {
  if (!doc.previewUrl) {
    return <p className="rounded-xl bg-surface-subtle p-4 text-sm text-text-secondary">Source preview unavailable for this document.</p>;
  }
  if (isImageDocument(doc.mimeType ?? "", doc.name)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={doc.previewUrl} alt={`Original ${doc.name}`} className="max-h-[70dvh] w-full rounded-xl object-contain" />;
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-surface-subtle p-6 text-center">
      <FileText aria-hidden="true" className="size-9 text-primary" />
      <a href={doc.previewUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open PDF ${doc.name}`} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-text hover:bg-primary-hover">Open PDF</a>
    </div>
  );
}
