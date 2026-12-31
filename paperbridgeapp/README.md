This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Groq OCR

The OCR route uses Groq's Responses API for image and PDF transcription. PDF
pages are rendered locally and sent to Groq one at a time. Copy `.env.example`
to `.env.local`, then set `GROQ_API_KEY` and a vision-capable model that
supports strict structured outputs in `GROQ_MODEL` (the example uses
`qwen/qwen3.8-27b`).
Local PDF rendering requires Node.js 22.13 or later.

To use OpenAI instead, set `OCR_PROVIDER=openai`, `OPENAI_API_KEY`, and
`OPENAI_MODEL`. To use Azure OpenAI, set `OCR_PROVIDER=azure` and provide
`AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT`, and
`AZURE_OPENAI_API_KEY`.

Keep API keys out of source control and do not expose them through
`NEXT_PUBLIC_*` variables.
