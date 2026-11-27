import type { Metadata, Viewport } from "next";

import { PatientSessionProvider } from "@/components/session/patient-session-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "PaperBridge",
  description:
    "Scan or import documents for one patient. Review the information before you approve it.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <PatientSessionProvider>{children}</PatientSessionProvider>
      </body>
    </html>
  );
}
