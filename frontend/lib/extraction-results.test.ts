import assert from "node:assert/strict";
import test from "node:test";

import {
  getDocumentExtractionDetails,
  toExtractionResultsView,
} from "./extraction-results";
import type {
  BatchExtractionResponse,
  OcrSuccessResponse,
} from "./extraction-adapter";
import type { SelectedDocument } from "@/types/documents";

test("keeps diagnoses, medications, and warnings scoped to the selected document", () => {
  const response: BatchExtractionResponse = {
    results: [
      {
        documentId: "doc-1",
        name: "document-one.pdf",
        status: "success",
        response: extraction("Diagnosis one", "Medication one", "Review one"),
      },
      {
        documentId: "doc-2",
        name: "document-two.pdf",
        status: "success",
        response: extraction("Diagnosis two", "Medication two", "Review two"),
      },
    ],
    succeeded: 2,
    failed: 0,
  };
  const view = toExtractionResultsView(response, [
    selectedDocument("doc-1", "document-one.pdf"),
    selectedDocument("doc-2", "document-two.pdf"),
  ]);

  const first = getDocumentExtractionDetails(view, "doc-1");
  assert.deepEqual(first.diagnoses.map((item) => item.description), [
    "Diagnosis one",
  ]);
  assert.deepEqual(first.medications.map((item) => item.text), [
    "Medication one",
  ]);
  assert.deepEqual(first.warnings.map((warning) => warning.message), [
    "Review one",
  ]);

  const second = getDocumentExtractionDetails(view, "doc-2");
  assert.deepEqual(second.diagnoses.map((item) => item.description), [
    "Diagnosis two",
  ]);
  assert.deepEqual(second.medications.map((item) => item.text), [
    "Medication two",
  ]);
  assert.deepEqual(second.warnings.map((warning) => warning.message), [
    "Review two",
  ]);
});

test("associates unlabelled results only when there is a single document", () => {
  const view = toExtractionResultsView(extraction("One diagnosis"), [
    selectedDocument("doc-1", "document-one.pdf"),
  ]);

  const details = getDocumentExtractionDetails(view, "doc-1");
  assert.deepEqual(details.diagnoses.map((item) => item.description), [
    "One diagnosis",
  ]);
});

function extraction(
  diagnosis?: string,
  medication?: string,
  flag?: string,
): OcrSuccessResponse {
  return {
    diagnoses: diagnosis
      ? [
          {
            text: diagnosis,
            page: 1,
            name: diagnosis,
            diagnosedAt: null,
            status: null,
            severity: null,
            icdCode: null,
          },
        ]
      : [],
    allergies: [],
    medications: medication
      ? [
          {
            text: medication,
            page: 1,
            substance: "Synthetic ingredient",
            dosage: "10",
            dosageUnit: "mg",
            administration: null,
            frequency: null,
            timing: "Once daily",
            status: "current",
            specialInstructions: null,
            schedule: "Once daily",
          },
        ]
      : [],
    flags: flag ? [flag] : [],
    pageCount: 1,
    rawPages: [{ markdown: "Patient: Example Person" }],
  };
}

function selectedDocument(id: string, name: string): SelectedDocument {
  return {
    id,
    file: new File(["synthetic"], name, { type: "application/pdf" }),
    name,
    mimeType: "application/pdf",
    source: "import",
  };
}
