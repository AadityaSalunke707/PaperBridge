import assert from "node:assert/strict";
import test from "node:test";

import { toExtractionResultsView } from "../lib/extraction-results.ts";

const selected = {
  id: "doc-a", name: "synthetic-example.pdf",
  mimeType: "application/pdf", previewUrl: "blob:synthetic",
};

test("frontend maps only classified response arrays, never raw OCR lines", () => {
  const body = {
    diagnoses: [
      {
        text: "Synthetic diagnosis (suspected)",
        page: 1,
        name: "Synthetic diagnosis",
        diagnosedAt: null,
        status: "suspected",
        severity: null,
        icdCode: null,
      },
      {
        text: "Seite 2 von 2",
        page: 2,
        name: "Seite 2 von 2",
        diagnosedAt: null,
        status: null,
        severity: null,
        icdCode: null,
      },
      {
        text: "Synthetic medication 10 mg 1-0-1",
        page: 2,
        name: "Synthetic medication 10 mg 1-0-1",
        diagnosedAt: null,
        status: null,
        severity: null,
        icdCode: null,
      },
    ],
    medications: [],
    allergies: [],
    flags: ["No medication entries were detected. Check the original letter."],
    pageCount: 2,
    rawPages: [{ markdown: "# Diagnosen\nSynthetic diagnosis" }, { markdown: "Synthetic medication 10 mg 1-0-1" }],
  };
  const response = { results: [{ documentId: "doc-a", name: selected.name, status: "success", response: body }], succeeded: 1, failed: 0 };
  const view = toExtractionResultsView(response, [selected]);
  assert.equal(view.raw, response);
  assert.equal(view.diagnoses.length, 3); // backend misclassification remains visible for doctor to exclude
  assert.equal(view.medications.length, 0); // do not invent from rawPages or diagnoses
  assert.equal(view.diagnoses[1].description, "Seite 2 von 2");
  assert.equal(view.diagnoses[0].description, "Synthetic diagnosis");
  assert.equal(view.diagnoses[1].sourceDocumentId, selected.id);
  assert.equal(view.warnings.length, 0); // absence is explained by section, not an urgent warning
});

test("correctly classified medication maps from response.medications, with source", () => {
  const body = {
    diagnoses: [],
    medications: [{
      text: "Synthetic drug 10 mg 1-0-1",
      page: 2,
      substance: "Synthetic drug",
      dosage: "10",
      dosageUnit: "mg",
      administration: null,
      frequency: "once daily",
      timing: null,
      status: "current",
      specialInstructions: null,
      schedule: "once daily",
    }],
    flags: [
      "Review every extracted item against the original letter before use. OCR confidence scores are not available.",
      "No allergy information was detected. This does not mean the patient has no allergies; check the original letter.",
      "OCR marked text as unclear or unreadable on page 2. Verify those details in the original.",
    ],
    allergies: [], pageCount: 2, rawPages: [],
  };
  const view = toExtractionResultsView({ results: [{ documentId: "doc-a", name: selected.name, status: "success", response: body }], succeeded: 1, failed: 0 }, [selected]);
  assert.equal(view.diagnoses.length, 0);
  assert.equal(view.medications.length, 1);
  assert.equal(view.medications[0].substance, "Synthetic drug");
  assert.equal(view.medications[0].dosage, "10");
  assert.equal(view.medications[0].dosageUnit, "mg");
  assert.equal(view.medications[0].schedule, "once daily");
  assert.equal(view.medications[0].sourceDocumentId, "doc-a");
  assert.equal(view.medications[0].page, 2);
  assert.equal(view.warnings.length, 1); // actionable OCR uncertainty only
});
