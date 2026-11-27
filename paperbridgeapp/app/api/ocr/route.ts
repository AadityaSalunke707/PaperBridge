import {
  extractDischargeLetter,
  structuredExtractionPrompt,
  structuredExtractionSchema,
  type OcrPage,
} from "@/lib/paperbridge/extract-discharge-letter";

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

function getResponseText(value: unknown): string | null {
  if (!isRecord(value)) return null;
  if (typeof value.output_text === "string") return value.output_text;
  if (!Array.isArray(value.output)) return null;

  const text = value.output.flatMap((item) => {
    if (!isRecord(item) || !Array.isArray(item.content)) return [];
    return item.content.flatMap((content) =>
      isRecord(content) &&
      content.type === "output_text" &&
      typeof content.text === "string"
        ? [content.text]
        : [],
    );
  });
  return text.length ? text.join("") : null;
}

const responseTextFormat = {
  type: "json_schema",
  name: "discharge_letter_extraction",
  strict: true,
  schema: {
    type: "object",
    properties: {
      pages: {
        type: "array",
        items: {
          type: "object",
          properties: {
            markdown: { type: "string" },
          },
          required: ["markdown"],
          additionalProperties: false,
        },
      },
      ...structuredExtractionSchema.properties,
    },
    required: ["pages", ...structuredExtractionSchema.required],
    additionalProperties: false,
  },
};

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

  const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT?.trim();
  if (!endpoint || !apiKey || !deployment) {
    const missingSettings = [
      !endpoint && "AZURE_OPENAI_ENDPOINT",
      !apiKey && "AZURE_OPENAI_API_KEY",
      !deployment && "AZURE_OPENAI_DEPLOYMENT",
    ].filter((setting): setting is string => Boolean(setting));
    return jsonError(
      `Configure ${missingSettings.join(", ")} in the server environment.`,
      503,
    );
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(endpoint);
  } catch {
    return jsonError("AZURE_OPENAI_ENDPOINT must be a valid HTTPS URL.", 503);
  }
  if (
    targetUrl.protocol !== "https:" ||
    targetUrl.username ||
    targetUrl.password ||
    (targetUrl.pathname !== "/" && targetUrl.pathname !== "") ||
    targetUrl.search ||
    targetUrl.hash
  ) {
    return jsonError("AZURE_OPENAI_ENDPOINT must be a valid HTTPS base URL.", 503);
  }

  let fileBytes: Uint8Array;
  try {
    fileBytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return jsonError("Could not read the uploaded document.", 400);
  }
  const mimeType = detectSupportedMimeType(fileBytes);
  if (!mimeType) {
    return jsonError("Only valid PDF, JPEG, and PNG files are supported.", 415);
  }

  const base64Document = Buffer.from(fileBytes).toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64Document}`;
  const documentInput =
    mimeType === "application/pdf"
      ? {
          type: "input_file",
          filename: "document.pdf",
          file_data: dataUrl,
          detail: "high",
        }
      : {
          type: "input_image",
          image_url: dataUrl,
          detail: "high",
        };
  const providerRequestUrl = new URL("/openai/v1/responses", targetUrl);
  const providerRequestBody = JSON.stringify({
    model: deployment,
    store: false,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text:
              "Transcribe all readable text from every page without summarizing " +
              "or changing its meaning. Preserve the original language, headings, " +
              "lists, and table rows. Put each page's transcription in " +
              "`pages[].markdown` and mark unreadable text as [unclear].\n\n" +
              structuredExtractionPrompt,
          },
          documentInput,
        ],
      },
    ],
    text: {
      format: {
        ...responseTextFormat,
      },
    },
  });
  const requestPreparedAt = Date.now();

  let providerResponse: Response | null = null;
  let responseBody = "";
  let providerDurationMs = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const providerAttemptStartedAt = Date.now();
    try {
      providerResponse = await fetch(providerRequestUrl, {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: providerRequestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      return jsonError(
        "Could not reach the Azure OpenAI endpoint. Check its URL and network access.",
        502,
      );
    }

    if (!providerResponse.ok) {
      return jsonError(
        `Azure OpenAI returned HTTP ${providerResponse.status}. Check the endpoint, key, and deployment name.`,
        502,
      );
    }

    try {
      responseBody = await providerResponse.text();
    } catch {
      return jsonError("Could not read the Azure OpenAI response body.", 502);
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
    return jsonError("Could not reach the Azure OpenAI endpoint.", 502);
  }
  const contentType =
    providerResponse.headers.get("content-type")?.split(";")[0]?.trim() ??
    "unknown";
  const contentLength =
    providerResponse.headers.get("content-length") ?? "unknown";
  const trimmedResponseBody = responseBody.trim();
  if (!trimmedResponseBody || trimmedResponseBody === "null") {
    return jsonError(
      `Azure OpenAI returned an empty/null response twice (HTTP ${providerResponse.status}, ${contentType}, content-length ${contentLength}). Check the endpoint and deployment health.`,
      502,
    );
  }

  let responseJson: unknown;
  try {
    responseJson = JSON.parse(responseBody.replace(/^\uFEFF/, ""));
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
      `Azure OpenAI returned an invalid response (HTTP ${providerResponse.status}, ${contentType}; ${responseBody.length} characters, ${bodyKind}). Check the endpoint and deployment configuration.`,
      502,
    );
  }

  const outputText = getResponseText(responseJson);
  if (!outputText) {
    return jsonError("Azure OpenAI returned no transcription text.", 502);
  }

  let providerResult: unknown;
  try {
    providerResult = JSON.parse(outputText);
  } catch {
    return jsonError("Azure OpenAI returned non-JSON transcription text.", 502);
  }

  if (!isRecord(providerResult) || !isOcrPages(providerResult.pages)) {
    return jsonError("Azure OpenAI returned an unexpected transcription shape.", 502);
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

  const extractionStartedAt = Date.now();
  const extraction = extractDischargeLetter(pages, providerResult);
  const extractionDurationMs = Date.now() - extractionStartedAt;
  const requestCompletedAt = Date.now();
  const timings = [
    `upload;dur=${uploadCompletedAt - requestStartedAt}`,
    `prepare;dur=${requestPreparedAt - uploadCompletedAt}`,
    `azure-openai;dur=${providerDurationMs}`,
    `extract;dur=${extractionDurationMs}`,
    `total;dur=${requestCompletedAt - requestStartedAt}`,
  ].join(", ");

  if (process.env.NODE_ENV === "development") {
    console.info(`[OCR timing] ${timings}`);
  }

  return Response.json(
    { ...extraction, rawPages: pages },
    {
      headers: {
        "Cache-Control": "no-store",
        "Server-Timing": timings,
      },
    },
  );
}
