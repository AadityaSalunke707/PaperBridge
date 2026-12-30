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

## Vercel deployment

Deploy the repository root as a Vercel project. [`vercel.json`](./vercel.json)
defines `frontend/` and `paperbridgeapp/` as separate Next.js services, routes
`/api/ocr` to the OCR service, and sends all other paths to the frontend.

Set `EXTRACTION_BACKEND_URL` on the frontend service to the HTTPS origin used
for this Vercel project (without a trailing slash), so its `/api/extract`
proxy reaches the routed OCR service. Set `AZURE_OPENAI_ENDPOINT`,
`AZURE_OPENAI_API_KEY`, and `AZURE_OPENAI_DEPLOYMENT` on the
`paperbridgeapp` service. Keep the API key server-side; do not use a
`NEXT_PUBLIC_*` variable.
