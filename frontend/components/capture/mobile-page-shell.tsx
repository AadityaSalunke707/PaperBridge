import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Light mobile page shell. 20px horizontal padding, iPhone safe-area
 * insets, vertical scrolling, no horizontal overflow, no forced extra
 * bottom space. No fake phone frame / status bar / browser bar.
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
        "mx-auto flex w-full max-w-md flex-col bg-background text-text-primary",
        // 20px horizontal padding + iPhone safe-area insets
        "pl-[calc(env(safe-area-inset-left)+1.25rem)] pr-[calc(env(safe-area-inset-right)+1.25rem)]",
        // top spacing + safe area; bottom = safe area only, no extra space
        "pt-[max(1.5rem,calc(env(safe-area-inset-top)+1rem))] pb-[env(safe-area-inset-bottom)]",
        className,
      )}
    >
      {children}
    </main>
  );
}
