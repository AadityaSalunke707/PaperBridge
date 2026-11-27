# PaperBridge

This repository is a small monorepo containing two independent Next.js apps:

- `frontend/` — document capture, review, and patient-facing UI.
- `paperbridgeapp/` — OCR app and Azure OpenAI integration.

Each app has its own `package.json`, lockfile, and README. Install and run
them from their respective directories.

```powershell
cd frontend
npm ci
npm run dev
```

In another terminal, run the OCR app on a separate port:

```powershell
cd paperbridgeapp
npm ci
npm run dev -- --port 3001
```

Configure OCR by copying `paperbridgeapp/.env.example` to
`paperbridgeapp/.env.local` and setting `AZURE_OPENAI_API_KEY`. Keep API keys
out of source control and browser-exposed `NEXT_PUBLIC_*` variables.
