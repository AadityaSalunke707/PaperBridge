import { Camera, FileText, Info, Trash, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/lib/document-selection";
import { cn } from "@/lib/utils";
import type { SelectedDocument } from "@/types/documents";

/**
 * Minimal document-selection confirmation (no following screen yet).
 * Lists files, source, image previews via temporary object URLs,
 * removal, adding more, and an honest "extraction isn't connected"
 * note. No page counts, no fake results. File names are untrusted and
 * rendered as plain text.
 */
export function SelectedDocumentsPreview({
  documents,
  onRemove,
  onAddScan,
  onAddImport,
  className,
}: {
  documents: SelectedDocument[];
  onRemove: (id: string) => void;
  onAddScan: () => void;
  onAddImport: () => void;
  className?: string;
}) {
  const count = documents.length;
  const countLabel = `${count} ${count === 1 ? "document" : "documents"}`;

  return (
    <section
      aria-labelledby="selected-documents-heading"
      className={cn(
        "rounded-2xl border border-border bg-surface p-4 shadow-[0_4px_16px_rgba(20,36,58,0.04)]",
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="selected-documents-heading"
          className="text-lg font-semibold text-text-primary"
        >
          Selected documents
        </h2>
        <p className="shrink-0 text-sm text-text-secondary">{countLabel}</p>
      </div>

      {/* Screen-reader announcement of changes. */}
      <p aria-live="polite" className="sr-only">
        {countLabel} selected
      </p>

      <ul className="mt-3 flex flex-col gap-3">
        {documents.map((doc) => (
          <li
            key={doc.id}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface-subtle p-3"
          >
            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary">
              {doc.previewUrl ? (
                // Temporary object URL; not a remote/optimised image. alt provided.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={doc.previewUrl}
                  alt={`Preview of ${doc.name}`}
                  className="size-full object-cover"
                />
              ) : (
                <FileText aria-hidden="true" className="size-5" />
              )}
            </span>

            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className="truncate text-sm font-medium text-text-primary"
                title={doc.name}
              >
                {doc.name}
              </span>
              <span className="text-xs text-text-secondary">
                Source: {doc.source}
              </span>
              <span className="text-xs text-text-secondary">
                {formatFileSize(doc.file.size)}
                {doc.mimeType ? ` · ${doc.mimeType}` : ""}
              </span>
            </span>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onRemove(doc.id)}
              aria-label={`Remove ${doc.name}`}
              className="size-12 shrink-0 rounded-xl text-text-muted hover:bg-danger-background hover:text-danger-text focus-visible:ring-ring"
            >
              <Trash aria-hidden="true" className="size-5" />
            </Button>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={onAddScan} className="min-h-12 rounded-xl">
          <Camera aria-hidden="true" className="size-4" />
          Scan another
        </Button>
        <Button type="button" variant="outline" onClick={onAddImport} className="min-h-12 rounded-xl">
          <Upload aria-hidden="true" className="size-4" />
          Import more
        </Button>
      </div>

      <p className="mt-4 flex items-start gap-2 rounded-xl bg-primary-soft p-3 text-sm leading-relaxed text-text-secondary">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <strong className="font-semibold text-text-primary">
            Extraction isn&rsquo;t connected yet.
          </strong>{" "}
          These files stay in memory on this device — nothing has been
          uploaded, and no patient information has been read from your
          documents. Review will come in a later step.
        </span>
      </p>
    </section>
  );
}
