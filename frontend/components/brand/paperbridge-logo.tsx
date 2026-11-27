import { cn } from "@/lib/utils";

/**
 * Small folded-paper / bridge-inspired mark (spec §10). Purely
 * decorative — hidden from assistive technology because the
 * PaperBridge wordmark sits next to it.
 */
export function PaperBridgeLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width="28"
      height="28"
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <rect width="32" height="32" rx="9" fill="var(--primary-soft, #EEECFF)" />
      {/* folded paper sheet */}
      <path
        d="M9 7.5h9.5L22.5 12v11.5a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 23.5V9A1.5 1.5 0 0 1 9 7.5Z"
        fill="var(--surface, #FFFFFF)"
        stroke="var(--primary, #5853D9)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 7.5v3.4a1 1 0 0 0 1 1h3.4"
        fill="var(--primary-soft, #EEECFF)"
        stroke="var(--primary, #5853D9)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* bridge arch */}
      <path
        d="M11 21.5c0-2.2 1.8-3.5 3.5-3.5s3.5 1.3 3.5 3.5"
        fill="none"
        stroke="var(--primary, #5853D9)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M11 21.5h7"
        stroke="var(--primary, #5853D9)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
