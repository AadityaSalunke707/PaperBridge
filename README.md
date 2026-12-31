# PaperBridge

This repository is a small monorepo containing two independent Next.js apps:

- `frontend/` — document capture, review, and patient-facing UI.
- `paperbridgeapp/` — OCR app with Groq, OpenAI, and Azure OpenAI integrations.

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
`paperbridgeapp/.env.local` and setting `GROQ_API_KEY`. The example uses Groq;
to use OpenAI set `OCR_PROVIDER=openai`, or use Azure OpenAI with
`OCR_PROVIDER=azure` and its endpoint, deployment, and key. Keep API keys out
of source control and browser-exposed `NEXT_PUBLIC_*` variables.
The OCR app requires Node.js 22.13 or later for local PDF rendering.

## Vercel deployment

Deploy the repository root as a Vercel project. [`vercel.json`](./vercel.json)
defines `frontend/` and `paperbridgeapp/` as separate Next.js services, routes
`/api/ocr` to the OCR service, and sends all other paths to the frontend.

In production, the frontend's `/api/extract` proxy uses the Vercel project's
production domain to reach the routed OCR service. Set `EXTRACTION_BACKEND_URL`
on the frontend service to override that origin (without a trailing slash),
such as when configuring a preview deployment. On the `paperbridgeapp`
service, set `OCR_PROVIDER=groq`, `GROQ_MODEL`, and `GROQ_API_KEY`, or set
`OCR_PROVIDER=openai` with `OPENAI_MODEL` and `OPENAI_API_KEY`, or set
`OCR_PROVIDER=azure` with `AZURE_OPENAI_ENDPOINT`,
`AZURE_OPENAI_API_KEY`, and `AZURE_OPENAI_DEPLOYMENT`. Keep keys server-side;
do not use `NEXT_PUBLIC_*` variables.
