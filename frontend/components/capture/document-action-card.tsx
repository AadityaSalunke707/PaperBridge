import type { ReactNode } from "react";

import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Full-card clickable action (spec §10). Native button, pale-lavender
 * icon container, strong dark label, right chevron, ≥48px target,
 * visible keyboard focus, restrained styling.
 */
export function DocumentActionCard({
  title,
  supportingText,
  icon,
  onClick,
  recommended = false,
  disabled = false,
  className,
}: {
  title: string;
  supportingText: string;
  icon: ReactNode;
  onClick: () => void;
  /** Stronger indigo border emphasis for the recommended action. */
  recommended?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "group flex min-h-[104px] w-full touch-manipulation items-center gap-4 rounded-2xl border bg-surface px-4 py-4 text-left",
        "shadow-[0_4px_16px_rgba(20,36,58,0.04)] transition",
        recommended
          ? "border-primary ring-1 ring-primary/20"
          : "border-border",
        // mouse hover
        "hover:border-border-strong hover:bg-surface-subtle",
        // pressed feedback — works on touch (hover doesn't on phones)
        "active:border-primary active:bg-primary-soft",
        // keyboard focus
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-base font-semibold text-text-primary">
          {title}
        </span>
        <span className="text-sm leading-snug text-text-secondary">
          {supportingText}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-active:translate-x-0.5"
      />
    </button>
  );
}
