import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Light mobile page shell. 20px horizontal padding, iPhone safe-area
 * insets and 24px bottom breathing room, vertical scrolling and no
 * horizontal overflow. No fake phone frame / status bar / browser bar.
 */
export function MobilePageShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background text-text-primary",
        // 20px horizontal padding + iPhone safe-area insets
        "pl-[calc(env(safe-area-inset-left)+1.25rem)] pr-[calc(env(safe-area-inset-right)+1.25rem)]",
        // keep the final button AND its helper text above the safe area
        "pt-[max(1.5rem,calc(env(safe-area-inset-top)+1rem))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {children}
    </main>
  );
}
