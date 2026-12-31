import { pdf as renderPdf } from "pdf-to-img";
import {
  extractDischargeLetter,
  structuredExtractionPrompt,
  structuredExtractionSchema,
  type OcrPage,
} from "@/lib/paperbridge/extract-discharge-letter";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

type OcrProvider = "azure" | "groq" | "openai";

type ProviderContent =
  | { type: "input_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string; detail: "high" }
  | {
      type: "input_image";
      image_url: string;
      detail: "auto" | "high";
    };

class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

class PdfRenderError extends Error {
  readonly status = 415;

  constructor() {
    super("Could not render the PDF locally. Check that it is valid and unencrypted.");
    this.name = "PdfRenderError";
  }
}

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

async function getProviderErrorCode(response: Response): Promise<string | null> {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return null;
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }

  if (!isRecord(body) || !isRecord(body.error)) return null;
  if (typeof body.error.code === "string") return body.error.code;
  if (typeof body.error.type === "string") return body.error.type;
  return null;
}

async function requestProvider(
  provider: OcrProvider,
  providerName: string,
  providerRequestUrl: URL,
  providerHeaders: HeadersInit,
  requestBody: string,
): Promise<{ result: unknown; durationMs: number }> {
  let responseBody = "";
  let providerResponse: Response | null = null;
  const requestStartedAt = Date.now();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      providerResponse = await fetch(providerRequestUrl, {
        method: "POST",
        headers: providerHeaders,
        body: requestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      throw new ProviderRequestError(
        `Could not reach ${providerName}. Check the endpoint and network access.`,
      );
    }

    if (!providerResponse.ok) {
      if (providerResponse.status === 429) {
        const errorCode = await getProviderErrorCode(providerResponse);
        if (
          (provider === "openai" || provider === "groq") &&
          (errorCode === "insufficient_quota" ||
            errorCode === "billing_hard_limit_reached")
        ) {
          throw new ProviderRequestError(
            `${providerName} API quota is exhausted. Check account billing, credits, and spending limits.`,
          );
        }
        if (errorCode === "rate_limit_exceeded") {
          throw new ProviderRequestError(
            `${providerName} rate limit reached. Wait briefly before trying again.`,
          );
        }
        throw new ProviderRequestError(
          `${providerName} returned HTTP 429. Check API quota, billing, and rate limits.`,
        );
      }
      throw new ProviderRequestError(
        `${providerName} returned HTTP ${providerResponse.status}. Check the endpoint, API key, and model name.`,
      );
    }

    try {
      responseBody = await providerResponse.text();
    } catch {
      throw new ProviderRequestError(
        `Could not read the ${providerName} response body.`,
      );
    }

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
    throw new ProviderRequestError(`Could not reach ${providerName}.`);
  }

  const contentType =
    providerResponse.headers.get("content-type")?.split(";")[0]?.trim() ??
    "unknown";
  const contentLength =
    providerResponse.headers.get("content-length") ?? "unknown";
  const trimmedResponseBody = responseBody.trim();
  if (!trimmedResponseBody || trimmedResponseBody === "null") {
    throw new ProviderRequestError(
      `${providerName} returned an empty/null response twice (HTTP ${providerResponse.status}, ${contentType}, content-length ${contentLength}). Check the model health.`,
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
    throw new ProviderRequestError(
      `${providerName} returned an invalid response (HTTP ${providerResponse.status}, ${contentType}; ${responseBody.length} characters, ${bodyKind}). Check the endpoint and model configuration.`,
    );
  }

  const outputText = getResponseText(responseJson);
  if (!outputText) {
    throw new ProviderRequestError(`${providerName} returned no transcription text.`);
  }

  let result: unknown;
  try {
    result = JSON.parse(outputText);
  } catch {
    throw new ProviderRequestError(
      `${providerName} returned non-JSON transcription text.`,
    );
  }

  return { result, durationMs: Date.now() - requestStartedAt };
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

const groqPageResponseTextFormat = {
  type: "json_schema",
  name: "discharge_page_extraction",
  strict: true,
  schema: {
    type: "object",
    properties: {
      markdown: { type: "string" },
      ...structuredExtractionSchema.properties,
    },
    required: ["markdown", ...structuredExtractionSchema.required],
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

  const provider = process.env.OCR_PROVIDER?.trim().toLowerCase() || "azure";
  if (provider !== "openai" && provider !== "azure" && provider !== "groq") {
    return jsonError("OCR_PROVIDER must be openai, azure, or groq.", 503);
  }

  const providerName =
    provider === "groq"
      ? "Groq"
      : provider === "openai"
        ? "OpenAI"
        : "Azure OpenAI";
  let providerRequestUrl: URL;
  let providerHeaders: HeadersInit;
  let model: string;
  if (provider === "groq" || provider === "openai") {
    const apiKey =
      provider === "groq"
        ? process.env.GROQ_API_KEY?.trim()
        : process.env.OPENAI_API_KEY?.trim();
    model =
      provider === "groq"
        ? process.env.GROQ_MODEL?.trim() ?? ""
        : process.env.OPENAI_MODEL?.trim() ?? "";
    const missingSettings = [
      !apiKey && (provider === "groq" ? "GROQ_API_KEY" : "OPENAI_API_KEY"),
      !model && (provider === "groq" ? "GROQ_MODEL" : "OPENAI_MODEL"),
    ].filter((setting): setting is string => Boolean(setting));
    if (!apiKey || !model) {
      return jsonError(
        `Configure ${missingSettings.join(", ")} in the server environment.`,
        503,
      );
    }

    providerRequestUrl = new URL(
      provider === "groq"
        ? "https://api.groq.com/openai/v1/responses"
        : "https://api.openai.com/v1/responses",
    );
    providerHeaders = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
  } else {
    const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
    const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
    model = process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ?? "";
    const missingSettings = [
      !endpoint && "AZURE_OPENAI_ENDPOINT",
      !apiKey && "AZURE_OPENAI_API_KEY",
      !model && "AZURE_OPENAI_DEPLOYMENT",
    ].filter((setting): setting is string => Boolean(setting));
    if (!endpoint || !apiKey || !model) {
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
    providerRequestUrl = new URL("/openai/v1/responses", targetUrl);
    providerHeaders = {
      "api-key": apiKey,
      "Content-Type": "application/json",
    };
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

  const pages: OcrPage[] = [];
  const diagnoses: unknown[] = [];
  const medications: unknown[] = [];
  let requestPreparedAt: number | null = null;
  let providerDurationMs = 0;
  const processBatch = async (
    documentInputs: ProviderContent[],
    firstPage: number,
    expectedPageCount: number | null,
  ): Promise<void> => {
    const lastPage = firstPage + (expectedPageCount ?? 1) - 1;
    const pageInstruction =
      provider === "groq"
        ? `The provided image is original document page ${firstPage}. Return its transcription in markdown and use page number ${firstPage} for extracted items.\n\n`
        : expectedPageCount === null
          ? ""
          : `The provided image(s) correspond to original document page(s) ${firstPage} through ${lastPage}. Return one pages[] entry per image, in the same order, and use the original 1-based page number for each extracted item.\n\n`;
    const extractionInstructions =
      provider === "groq" && mimeType === "application/pdf"
        ? structuredExtractionPrompt.replace(
            "Search the entire document, including every page, table, medication list, and text outside section headings.",
            "Search only the provided page images, including all visible tables, medication lists, and text outside section headings.",
          )
        : structuredExtractionPrompt;
    const requestBody = JSON.stringify({
      model,
      ...(provider === "groq" ? {} : { store: false }),
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text:
                pageInstruction +
                `Transcribe all readable text from ${provider === "groq" ? "this page" : "every page"} without summarizing ` +
                "or changing its meaning. Preserve the original language, headings, " +
                "lists, and table rows. " +
                (provider === "groq"
                  ? "Put this page's transcription in `markdown`"
                  : "Put each page's transcription in `pages[].markdown`") +
                " and mark unreadable text as [unclear].\n\n" +
                extractionInstructions,
            },
            ...documentInputs,
          ],
        },
      ],
      text: {
        format: {
          ...(provider === "groq"
            ? groqPageResponseTextFormat
            : responseTextFormat),
        },
      },
    });
    if (requestPreparedAt === null) requestPreparedAt = Date.now();

    const providerResult = await requestProvider(
      provider,
      providerName,
      providerRequestUrl,
      providerHeaders,
      requestBody,
    );
    providerDurationMs += providerResult.durationMs;

    if (!isRecord(providerResult.result)) {
      throw new ProviderRequestError(
        `${providerName} returned an unexpected extraction response.`,
      );
    }

    if (provider === "groq") {
      if (
        typeof providerResult.result.markdown !== "string" ||
        !Array.isArray(providerResult.result.diagnoses) ||
        !Array.isArray(providerResult.result.medications)
      ) {
        throw new ProviderRequestError(
          `${providerName} returned an unexpected page extraction response.`,
        );
      }
      pages.push({ markdown: providerResult.result.markdown });
    } else {
      if (
        !isOcrPages(providerResult.result.pages) ||
        !Array.isArray(providerResult.result.diagnoses) ||
        !Array.isArray(providerResult.result.medications)
      ) {
        throw new ProviderRequestError(
          `${providerName} returned an unexpected extraction response.`,
        );
      }
      if (
        expectedPageCount !== null &&
        providerResult.result.pages.length !== expectedPageCount
      ) {
        throw new ProviderRequestError(
          `${providerName} returned an unexpected number of transcribed pages.`,
        );
      }
      pages.push(...providerResult.result.pages);
    }

    diagnoses.push(...providerResult.result.diagnoses);
    medications.push(...providerResult.result.medications);
  };

  try {
    if (provider === "groq" && mimeType === "application/pdf") {
      let document: Awaited<ReturnType<typeof renderPdf>>;
      try {
        document = await renderPdf(Buffer.from(fileBytes), {
          scale: 1.5,
          format: "jpeg",
        });
      } catch {
        throw new PdfRenderError();
      }

      try {
        if (document.length === 0) throw new PdfRenderError();
        const iterator = document[Symbol.asyncIterator]();
        let pageNumber = 0;
        while (true) {
          let nextPage: IteratorResult<Buffer>;
          try {
            nextPage = await iterator.next();
          } catch {
            throw new PdfRenderError();
          }
          if (nextPage.done) break;

          pageNumber += 1;
          await processBatch(
            [
              {
                type: "input_image",
                image_url: `data:image/jpeg;base64,${nextPage.value.toString("base64")}`,
                detail: "auto",
              },
            ],
            pageNumber,
            1,
          );
        }
      } finally {
        await document.destroy();
      }
    } else {
      const base64Document = Buffer.from(fileBytes).toString("base64");
      const dataUrl = `data:${mimeType};base64,${base64Document}`;
      const documentInput: ProviderContent =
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
              detail: provider === "groq" ? "auto" : "high",
            };
      await processBatch(
        [documentInput],
        1,
        mimeType === "application/pdf" ? null : 1,
      );
    }
  } catch (error) {
    if (
      error instanceof ProviderRequestError ||
      error instanceof PdfRenderError
    ) {
      return jsonError(error.message, error.status ?? 502);
    }
    throw error;
  }

  if (pages.length === 0 || !pages.some((page) => page.markdown.trim())) {
    return jsonError(
      "No readable text was returned. Retake the scan or check the document.",
      422,
    );
  }

  const extractionStartedAt = Date.now();
  const extraction = extractDischargeLetter(pages, { diagnoses, medications });
  const extractionDurationMs = Date.now() - extractionStartedAt;
  const requestCompletedAt = Date.now();
  const timings = [
    `upload;dur=${uploadCompletedAt - requestStartedAt}`,
    `prepare;dur=${(requestPreparedAt ?? requestStartedAt) - uploadCompletedAt}`,
    `${provider};dur=${providerDurationMs}`,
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
