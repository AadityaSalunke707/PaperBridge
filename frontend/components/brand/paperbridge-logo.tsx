import Image from "next/image";
import Link from "next/link";

import logoImage from "@/app/assets/logo.png";
import { cn } from "@/lib/utils";

/**
 * PaperBridge brand logo. Uses the supplied asset
 * (`frontend/app/assets/logo.png`; see note re `frontend/assets/`).
 * Clicking the logo goes home (`/`). Keep `href` consistent with
 * whether a wordmark sits beside it.
 */
export function PaperBridgeLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="PaperBridge — home"
      className={cn(
        "inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <Image
        src={logoImage}
        alt="PaperBridge"
        width={28}
        height={28}
        priority
        className="size-7"
      />
    </Link>
  );
}
