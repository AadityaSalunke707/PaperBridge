/**
 * Same-origin Next.js server proxy for the extraction backend.
 *
 * Browser sends multipart `file` to `/api/extract`; this forwards it
 * to the backend `POST {EXTRACTION_BACKEND_URL}/api/ocr`. Keeps the
 * backend address server-only + configurable; no secrets here; no
 * Mistral call from the browser; nothing logged; request/response
 * passed through unchanged. Backend owns OCR + `MISTRAL_OCR_*`.
 */
const BACKEND_URL =
  process.env.EXTRACTION_BACKEND_URL?.trim() ||
  (process.env.VERCEL_ENV === "production" &&
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3001");

export async function POST(request: Request): Promise<Response> {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "Send the document as multipart form data." },
      { status: 400 },
    );
  }

  const backendUrl = `${BACKEND_URL.replace(/\/$/, "")}/api/ocr`;

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl, {
      method: "POST",
      body: formData, // forward `file`; no auth secret added here
      cache: "no-store",
    });
  } catch {
    // Backend unreachable. 504 (distinct from backend's own 502).
    return Response.json(
      { error: "Could not reach the extraction backend.", kind: "backend-unreachable" },
      { status: 504, headers: { "X-PaperBridge-Proxy": "backend-unreachable" } },
    );
  }

  const body = await upstream.text();
  return new Response(body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
      // Distinguish: response came from backend /api/ocr vs proxy itself.
      "X-PaperBridge-Proxy": "backend",
    },
  });
}
