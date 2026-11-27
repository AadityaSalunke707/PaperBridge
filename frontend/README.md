# PaperBridge frontend

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 ·
shadcn/ui · lucide-react. Mobile-first. System font stack (no network
font). Light-only for now. No second styling system; no Redux.

## Getting started

```bash
npm install      # existing npm + lockfile
npm run dev      # http://localhost:3000
```

On iPhone, open over HTTPS (or localhost) so camera capture works.

JPEG/PNG scans and imports are checked locally for page edges and
perspective-corrected when the corners are clear. If detection is uncertain,
the original image is kept; PDFs are unchanged.

## Scripts

- `npm run dev` — dev server
- `npm run build` — production build
- `npm run start` — serve production build
- `npm run lint` — ESLint
- `npx tsc --noEmit` — type check

## Structure

```
app/                 Routes, root layout, globals.css (design tokens)
  page.tsx           Home (/) = mobile start screen
  documents/         /documents = mobile document-collection view
  extracting/        /extracting = extraction waiting screen
  layout.tsx         html/body, metadata, viewport (safe-area), session provider
  globals.css        Tailwind + shadcn + PaperBridge semantic tokens

components/
  brand/             PaperBridgeLogo
  capture/           Patient-session UI (start screen, document collection, ...)
  extraction/        Extraction waiting screen + typed adapter
  session/           PatientSessionProvider + usePatientSession (shared memory state)
  ui/                shadcn/ui primitives (button, card, alert, dialog) — generated

hooks/               useDocumentSelection (local in-memory state)
lib/                 document-selection, local document crop, extraction helpers + utils (cn)
types/               Shared types (DocumentSource, SelectedDocument, ...)
```

## Conventions

- **Client components only where needed** (`"use client"`); keep the rest server-rendered.
- **Local React state + one small session context** (no global store, no Redux); documents survive navigation.
- **Styling:** Tailwind classes + shadcn; semantic tokens in `globals.css`; no inline second styling system.
- **Naming:** PascalCase components, kebab-case files, camelCase functions/vars, `SCREAMING_SNAKE` constants.
- **Accessibility:** semantic elements, real `<button>`, visible focus, 48px targets, labels, no colour-only meaning, `prefers-reduced-motion`.

## Data & integration boundaries

- Selected documents are **in memory only** until extraction starts: never persisted (localStorage/IndexedDB), never logged, never sent to analytics. Image edge detection and cropping happen locally; extraction uploads the selected files to the configured backend.
- Temporary `URL.createObjectURL`s are revoked when the session is cleared/unmounts; on removal they are retained for a brief Undo then revoked; never while a preview or Undo needs them.
- **`onFilesSelected(files, source)`** (`source`: `"camera" | "import"`) is the integration boundary; it does not upload. `MAX_FILE_SIZE_BYTES` / `MAX_DOCUMENT_COUNT` are `null` pending backend agreement. Supported types (JPEG/PNG/PDF) are configuration.
- **HEIC/iPhone:** support flagged as a backend integration requirement; files are never silently relabelled.
- Clinical output formatting is kept separate from presentation; no clinical claims in UI.
- The results view compares patient names found in explicit patient-name fields and German discharge-letter subject/narrative lines in returned OCR pages. Conflicting or unreadable names are flagged for review; matching names do not verify identity. The comparison stays in memory and is not logged.
- No patient verification, approval, pairing, or transfer to hospital software is implemented.

## UI states implemented (first screen)

Initial · picker cancelled · valid image · several files · invalid-selection feedback (valid kept) · removed · empty after removal. No fake processing, backend connectivity, patient checks, or approval.
