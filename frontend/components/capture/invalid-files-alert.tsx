import { CircleExclamationPoint, X } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SUPPORTED_TYPES_LABEL } from "@/lib/document-selection";

/**
 * Understandable feedback for unsupported files. Valid selections are
 * kept; file names are untrusted and rendered as plain text.
 */
export function InvalidFilesAlert({
  fileNames,
  onDismiss,
  className,
}: {
  fileNames: string[];
  onDismiss: () => void;
  className?: string;
}) {
  if (fileNames.length === 0) return null;

  return (
    <Alert
      role="alert"
      className={`rounded-xl border-warning-border bg-warning-background text-warning-text ${className ?? ""}`}
    >
      <CircleExclamationPoint aria-hidden="true" className="size-5" />
      <AlertTitle className="text-warning-text">
        Some files weren&rsquo;t added
      </AlertTitle>
      <AlertDescription className="text-warning-text">
        <span className="block">
          Supported formats are {SUPPORTED_TYPES_LABEL}. Unsupported files
          were skipped; valid files were kept.
        </span>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {fileNames.map((name, index) => (
            <li key={`${name}-${index}`} className="break-words">
              {name}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-2 inline-flex min-h-12 items-center gap-1 rounded-lg px-2 text-sm font-medium underline underline-offset-2 hover:bg-warning-border/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
          Dismiss
        </button>
      </AlertDescription>
    </Alert>
  );
}
