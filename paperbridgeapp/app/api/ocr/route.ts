import { extractDischargeLetter, type OcrPage } from "@/lib/paperbridge/extract-discharge-letter";
import { verifyExtraction } from "@/lib/paperbridge/verify-extraction";

declare const process: { env: Record<string, string | undefined> };

const MAX_FILE_BYTES = 20 * 1024 * 1024;

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

function detectSupportedMimeType(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOcrPage(value: unknown): value is OcrPage {
  return isRecord(value) && typeof value.markdown === "string";
}

function isOcrPages(value: unknown): value is OcrPage[] {
  return Array.isArray(value) && value.every(isOcrPage);
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function POST(request: Request): Promise<Response> {
  const requestStartedAt = Date.now();
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("Send the document as multipart form data.", 400);
  }
  const uploadCompletedAt = Date.now();

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError("Choose a PDF, JPEG, or PNG document.", 400);
  }
  if (file.size === 0) {
    return jsonError("The selected document is empty.", 400);
  }
  if (file.size > MAX_FILE_BYTES) {
    return jsonError("The document exceeds the 20 MB prototype limit.", 413);
  }

  const endpoint = process.env.MISTRAL_OCR_ENDPOINT?.trim();
  const apiKey = process.env.MISTRAL_OCR_API_KEY?.trim();
  const authHeader =
    process.env.MISTRAL_OCR_AUTH_HEADER?.trim() || "Authorization";
  const authSchemeValue = process.env.MISTRAL_OCR_AUTH_SCHEME;
  const authScheme =
    authSchemeValue === undefined ? "Bearer" : authSchemeValue.trim();
  const deployment = process.env.MISTRAL_OCR_DEPLOYMENT?.trim();
  if (!endpoint || !apiKey || !deployment) {
    const missingSettings = [
      !endpoint && "MISTRAL_OCR_ENDPOINT",
      !apiKey && "MISTRAL_OCR_API_KEY",
      !deployment && "MISTRAL_OCR_DEPLOYMENT",
    ].filter((setting): setting is string => Boolean(setting));
    return jsonError(
      `Configure ${missingSettings.join(", ")} in the server environment.`,
      503,
    );
  }
  if (!/^[A-Za-z0-9-]+$/.test(authHeader) || /[\r\n]/.test(authScheme)) {
    return jsonError(
      "Configure a valid MISTRAL_OCR_AUTH_HEADER and MISTRAL_OCR_AUTH_SCHEME.",
      503,
    );
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(endpoint);
  } catch {
    return jsonError("MISTRAL_OCR_ENDPOINT must be a valid HTTPS URL.", 503);
  }
  if (targetUrl.protocol !== "https:" || targetUrl.username || targetUrl.password) {
    return jsonError("MISTRAL_OCR_ENDPOINT must be a valid HTTPS URL.", 503);
  }

  let fileBuffer: Uint8Array;
  try {
    fileBuffer = new Uint8Array(await file.arrayBuffer());
  } catch {
    return jsonError("Could not read the uploaded document.", 400);
  }
  const mimeType = detectSupportedMimeType(fileBuffer);
  if (!mimeType) {
    return jsonError("Only valid PDF, JPEG, and PNG files are supported.", 415);
  }

  const base64Document = encodeBase64(fileBuffer);
  const dataUrl = `data:${mimeType};base64,${base64Document}`;
  const document =
    mimeType === "application/pdf"
      ? { type: "document_url", document_url: dataUrl }
      : { type: "image_url", image_url: dataUrl };
  const providerRequestBody = JSON.stringify({
    model: deployment,
    document,
    // We only use the markdown text; skip returning embedded images.
    include_image_base64: false,
  });
  const requestPreparedAt = Date.now();

  let providerResponse: Response | null = null;
  let responseBody = "";
  let providerDurationMs = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const providerAttemptStartedAt = Date.now();
    try {
      providerResponse = await fetch(endpoint, {
        method: "POST",
        headers: {
          [authHeader]: authScheme ? `${authScheme} ${apiKey}` : apiKey,
          "Content-Type": "application/json",
        },
        body: providerRequestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      return jsonError(
        "Could not reach the Foundry OCR endpoint. Check its URL and network access.",
        502,
      );
    }

    if (!providerResponse.ok) {
      return jsonError(
        `Foundry OCR returned HTTP ${providerResponse.status}. Check the target URI, key, and deployment name.`,
        502,
      );
    }

    try {
      responseBody = await providerResponse.text();
    } catch {
      return jsonError("Could not read the Foundry OCR response body.", 502);
    }
    providerDurationMs += Date.now() - providerAttemptStartedAt;

    const trimmedResponseBody = responseBody.trim();
    if (
      (trimmedResponseBody && trimmedResponseBody !== "null") ||
      attempt === 1
    ) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  if (!providerResponse) {
    return jsonError("Could not reach the Foundry OCR endpoint.", 502);
  }
  const contentType =
    providerResponse.headers.get("content-type")?.split(";")[0]?.trim() ??
    "unknown";
  const contentLength =
    providerResponse.headers.get("content-length") ?? "unknown";
  const trimmedResponseBody = responseBody.trim();
  if (!trimmedResponseBody || trimmedResponseBody === "null") {
    return jsonError(
      `Foundry returned an empty/null response twice (HTTP ${providerResponse.status}, ${contentType}, content-length ${contentLength}). Check the full Target URI and deployment health.`,
      502,
    );
  }

  let providerResult: unknown;
  try {
    providerResult = JSON.parse(responseBody.replace(/^\uFEFF/, ""));
  } catch {
    const bodyStart = responseBody.trimStart();
    const bodyKind = !bodyStart
      ? "empty"
      : bodyStart.startsWith("<")
        ? "HTML-like"
        : /^[{\[]/.test(bodyStart)
          ? "malformed JSON-like"
          : "plain text";
    return jsonError(
      `Foundry OCR returned non-JSON content (HTTP ${providerResponse.status}, ${contentType}; ${responseBody.length} characters, ${bodyKind}). Check the exact deployment URI and request format.`,
      502,
    );
  }

  if (
    !isRecord(providerResult) ||
    !isOcrPages(providerResult.pages)
  ) {
    return jsonError("Foundry OCR returned an unexpected response shape.", 502);
  }

  const pages = providerResult.pages.map((page) => ({
    markdown: page.markdown,
  }));
  if (pages.length === 0 || !pages.some((page) => page.markdown.trim())) {
    return jsonError(
      "No readable text was returned. Retake the scan or check the document.",
      422,
    );
  }

  if (process.env.NODE_ENV === "development") {
    console.info(
      `[OCR timing] upload=${uploadCompletedAt - requestStartedAt}ms ` +
        `prepare=${requestPreparedAt - uploadCompletedAt}ms ` +
        `Foundry=${providerDurationMs}ms`,
    );
  }

  // Parse, then run the deterministic safety rules. If verification fails
  // we return an error rather than unchecked data.
  let extraction: ReturnType<typeof extractDischargeLetter>;
  let verification: ReturnType<typeof verifyExtraction>;
  try {
    extraction = extractDischargeLetter(pages);
    verification = verifyExtraction(extraction);
  } catch {
    return jsonError("Could not verify the extracted data. Please try again.", 500);
  }

  return Response.json(
    { ...extraction, verification, rawPages: pages },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
