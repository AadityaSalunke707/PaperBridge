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

## Scripts

- `npm run dev` — dev server
- `npm run build` — production build
- `npm run start` — serve production build
- `npm run lint` — ESLint
- `npx tsc --noEmit` — type check

## Structure

```
app/                 Routes, root layout, globals.css (design tokens)
  page.tsx           Home = mobile start screen
  layout.tsx         html/body, metadata, viewport (safe-area)
  globals.css        Tailwind + shadcn + PaperBridge semantic tokens

components/
  brand/             PaperBridgeLogo
  capture/           Patient-session UI (start screen, action card, ...)
  ui/                shadcn/ui primitives (button, card, alert) — generated

hooks/               useDocumentSelection (local in-memory state)
lib/                 document-selection helpers + utils (cn)
types/               Shared types (DocumentSource, SelectedDocument, ...)
```

## Conventions

- **Client components only where needed** (`"use client"`); keep the rest server-rendered.
- **Local React state**; no global store.
- **Styling:** Tailwind classes + shadcn; semantic tokens in `globals.css`; no inline second styling system.
- **Naming:** PascalCase components, kebab-case files, camelCase functions/vars, `SCREAMING_SNAKE` constants.
- **Accessibility:** semantic elements, real `<button>`, visible focus, 48px targets, labels, no colour-only meaning, `prefers-reduced-motion`.

## Data & integration boundaries

- Selected documents are **in memory only**: never persisted (localStorage/IndexedDB), never uploaded, never logged, never sent to analytics.
- Temporary `URL.createObjectURL` previews are revoked on removal/unmount.
- **`onFilesSelected(files, source)`** (`source`: `"camera" | "import"`) is the integration boundary; it does not upload. `MAX_FILE_SIZE_BYTES` / `MAX_DOCUMENT_COUNT` are `null` pending backend agreement. Supported types (JPEG/PNG/PDF) are configuration.
- **HEIC/iPhone:** support flagged as a backend integration requirement; files are never silently relabelled.
- Clinical output formatting is kept separate from presentation; no clinical claims in UI.
- No OCR, patient matching, approval, pairing, or upload in this layer yet.

## UI states implemented (first screen)

Initial · picker cancelled · valid image · several files · invalid-selection feedback (valid kept) · removed · empty after removal. No fake processing, backend connectivity, patient checks, or approval.
