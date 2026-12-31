import assert from "node:assert/strict";
import test from "node:test";

import {
  createBackendExtractionAdapter,
  type ExtractionProgress,
} from "./extraction-adapter";
import type { SelectedDocument } from "@/types/documents";

const successfulResponse = {
  diagnoses: [],
  allergies: [],
  medications: [],
  flags: [],
  pageCount: 1,
  rawPages: [{ markdown: "Patient: Test Person" }],
};

test("submits documents sequentially and reports each progress state", async () => {
  const originalFetch = globalThis.fetch;
  const requestOrder: string[] = [];
  const progress: ExtractionProgress[] = [];
  let activeRequests = 0;
  let maxActiveRequests = 0;

  globalThis.fetch = async (_input, init) => {
    const body = init?.body;
    assert.ok(body instanceof FormData);
    const file = body.get("file");
    assert.ok(file instanceof File);
    requestOrder.push(file.name);
    activeRequests += 1;
    maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
    await new Promise((resolve) => setTimeout(resolve, 5));
    activeRequests -= 1;
    return Response.json(successfulResponse);
  };

  try {
    const outcome = await createBackendExtractionAdapter().extract(
      [document("first.jpg"), document("second.jpg")],
      (item) => progress.push(item),
    );

    assert.equal(outcome.status, "success");
    assert.deepEqual(requestOrder, ["first.jpg", "second.jpg"]);
    assert.equal(maxActiveRequests, 1);
    assert.deepEqual(
      progress.map(({ index, status }) => `${index}:${status}`),
      ["1:processing", "1:complete", "2:processing", "2:complete"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("continues to the next document after a failure and explains backend outage", async () => {
  const originalFetch = globalThis.fetch;
  const requestOrder: string[] = [];
  const progress: ExtractionProgress[] = [];

  globalThis.fetch = async (_input, init) => {
    const body = init?.body;
    assert.ok(body instanceof FormData);
    const file = body.get("file");
    assert.ok(file instanceof File);
    requestOrder.push(file.name);

    if (file.name === "first.jpg") {
      return Response.json(
        { error: "Could not reach the extraction backend." },
        {
          status: 504,
          headers: { "X-PaperBridge-Proxy": "backend-unreachable" },
        },
      );
    }

    return Response.json(successfulResponse);
  };

  try {
    const outcome = await createBackendExtractionAdapter().extract(
      [document("first.jpg"), document("second.jpg")],
      (item) => progress.push(item),
    );

    assert.equal(outcome.status, "failure");
    if (outcome.status === "failure") {
      assert.match(outcome.message, /backend server is running/);
    }
    assert.deepEqual(requestOrder, ["first.jpg", "second.jpg"]);
    assert.deepEqual(
      progress.map(({ index, status }) => `${index}:${status}`),
      ["1:processing", "1:failed", "2:processing", "2:complete"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reports an upstream timeout without calling it a backend connection failure", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json(
      { error: "OCR timed out." },
      { status: 504, headers: { "X-PaperBridge-Proxy": "backend" } },
    );

  try {
    const outcome = await createBackendExtractionAdapter().extract([
      document("timed-out.jpg"),
    ]);

    assert.equal(outcome.status, "failure");
    if (outcome.status === "failure") {
      assert.match(outcome.message, /timed out/);
      assert.doesNotMatch(outcome.message, /backend server is running/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("shows a safe backend diagnostic for an upstream server error", async () => {
  const originalFetch = globalThis.fetch;
  const diagnostic =
    "Azure OpenAI returned HTTP 401. Check the endpoint, key, and deployment name.";
  globalThis.fetch = async () =>
    Response.json(
      { error: diagnostic },
      { status: 502, headers: { "X-PaperBridge-Proxy": "backend" } },
    );

  try {
    const outcome = await createBackendExtractionAdapter().extract([
      document("upstream-error.jpg"),
    ]);

    assert.equal(outcome.status, "failure");
    if (outcome.status === "failure") {
      assert.equal(outcome.message, diagnostic);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function document(name: string): SelectedDocument {
  return {
    id: name,
    file: new File(["synthetic"], name, { type: "image/jpeg" }),
    name,
    mimeType: "image/jpeg",
    source: "camera",
    previewUrl: undefined,
  };
}
