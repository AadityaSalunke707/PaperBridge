import { Info } from "lucide-react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Informational card (spec §10). Pale lavender, small icon, quiet.
 * Explicitly NOT presented as a clinical safety guarantee.
 */
export function PatientSessionNotice({ className }: { className?: string }) {
  return (
    <Card
      className={cn(
        "flex-row items-center gap-3 rounded-2xl border-transparent bg-primary-soft p-4 ring-0",
        className,
      )}
    >
      <Info aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-text-primary">
          One patient, one session
        </p>
        <p className="mt-1 text-sm leading-relaxed text-text-secondary">
          You can add several letters. We&rsquo;ll flag missing patient
          details and unclear information for your review.
        </p>
      </div>
    </Card>
  );
}
