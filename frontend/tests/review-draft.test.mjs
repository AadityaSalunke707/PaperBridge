// Synthetic-only review-model checks. No uploaded files, patient fixtures, or test framework.
import assert from "node:assert/strict";
import test from "node:test";

import {
  excludeDocumentItems, newDiagnosis, newMedication, restoreItems, saveFields, toReviewDraft, toggleIncluded,
} from "../lib/review-draft.ts";

test("maps only supported extraction fields and preserves document/page references", () => {
  const view = {
    diagnoses: [
      { id: "d1", description: "Synthetic diagnosis A", page: 2, sourceDocumentId: "doc1", sourceName: "example.pdf" },
      { id: "d2", description: "Synthetic diagnosis B", page: 3, sourceDocumentId: "doc1", sourceName: "example.pdf" },
    ],
    medications: [
      { id: "m1", text: "Sample product 10 mg 1-0-1", substance: "Sample ingredient", strength: "10 mg", schedule: "1-0-1", page: 4, sourceDocumentId: "doc1", sourceName: "example.pdf" },
      { id: "m2", text: "Sample product only", substance: null, strength: null, schedule: null, page: 5, sourceDocumentId: "doc1", sourceName: "example.pdf" },
    ],
  };
  const result = toReviewDraft(view);
  assert.equal(result.diagnoses[0].dateDiagnosed, "");
  assert.equal(result.diagnoses[0].status, "");
  assert.equal(result.diagnoses[0].severity, "");
  assert.equal(result.diagnoses[0].icdCode, "");
  assert.equal(result.diagnoses[0].source.page, 2);
  assert.equal(result.medications[0].ingredient, "Sample ingredient");
  assert.equal(result.medications[0].strength, "");
  assert.equal(result.medications[0].extractedMgMatch, "10 mg");
  assert.equal(result.medications[0].frequency, "1-0-1");
  assert.equal(result.medications[0].dose, "");
  assert.equal(result.medications[0].route, "");
  assert.equal(result.medications[0].specialInstructions, "");
  assert.equal(result.medications[0].sourceWording, view.medications[0].text);
  assert.equal(result.medications[1].ingredient, "");
  assert.equal(result.medications[1].product, ""); // do not guess a brand from text
  assert.equal(result.medications[1].source.documentId, "doc1");
  assert.equal(result.medications[0].original, view.medications[0]);
});

test("manual partial dates, statuses, concentrations, dose and instructions stay distinct", () => {
  const diagnosis = newDiagnosis("manual-d1");
  const editedDiagnosis = saveFields(diagnosis, {
    ...diagnosis, name: "Example diagnosis", dateDiagnosed: "2024",
    status: "suspected", severity: "grade II",
  }, ["name", "dateDiagnosed", "status", "severity"]);
  assert.equal(editedDiagnosis.dateDiagnosed, "2024");
  assert.equal(editedDiagnosis.status, "suspected");
  assert.equal(editedDiagnosis.origin, "manual");
  assert.deepEqual(editedDiagnosis.manualFields, ["name", "dateDiagnosed", "status", "severity"]);
  assert.equal(diagnosis.name, ""); // cancellation never mutates source
  const complete = saveFields(editedDiagnosis, {
    ...editedDiagnosis, dateDiagnosed: "approximately March 2024",
    status: "historical", icdCode: "X00.0",
  }, ["dateDiagnosed", "status", "icdCode"]);
  assert.equal(complete.dateDiagnosed, "approximately March 2024");
  assert.equal(complete.status, "historical");
  assert.equal(complete.icdCode, "X00.0");

  const medication = newMedication("manual-m1");
  const editedMedication = saveFields(medication, {
    ...medication, product: "Example brand", strength: "5 mg/mL",
    dose: "1/2 mL", frequency: "weekly as needed after meals",
    specialInstructions: "Do not exceed the stated maximum.\nAdjust only as instructed.",
    status: "discontinued",
  }, ["product", "strength", "dose", "frequency", "specialInstructions", "status"]);
  assert.equal(editedMedication.ingredient, "");
  assert.equal(editedMedication.product, "Example brand");
  assert.equal(editedMedication.strength, "5 mg/mL");
  assert.equal(editedMedication.dose, "1/2 mL");
  assert.equal(editedMedication.specialInstructions.includes("\n"), true);
  assert.equal(editedMedication.included, true); // discontinued is NOT auto-excluded
  const excluded = toggleIncluded(editedMedication);
  assert.equal(excluded.included, false);
  assert.equal(toggleIncluded(excluded).included, true);
  assert.equal(excluded.status, "discontinued");
  assert.equal(medication.included, true);
});

test("edits retain original extracted wording and source; custom status remains verbatim", () => {
  const original = { id: "m3", text: "Synthetic full wording", substance: "A", strength: "2 drops/mL", schedule: null, page: 1, sourceName: "source.pdf" };
  const mapped = toReviewDraft({ diagnoses: [], medications: [original] }).medications[0];
  const saved = saveFields(mapped, {
    ...mapped, product: "Brand X", status: "other", statusText: "As written in source",
    specialInstructions: "Only if symptoms recur",
  }, ["product", "status", "statusText", "specialInstructions"]);
  assert.equal(saved.original, original);
  assert.equal(saved.source.documentName, "source.pdf");
  assert.equal(saved.source.page, 1);
  assert.equal(saved.sourceWording, original.text);
  assert.equal(saved.statusText, "As written in source");
  assert.equal(original.text, "Synthetic full wording");
});

function scopeDraft() {
  return toReviewDraft({
    diagnoses: [
      { id: "d1", description: "A", sourceDocumentId: "doc1" },
      { id: "d2", description: "B", sourceDocumentId: "doc2" },
    ],
    medications: [
      { id: "m1", text: "M1", substance: "x", sourceDocumentId: "doc2" },
      { id: "m2", text: "M2", substance: "y", sourceDocumentId: "doc1" },
    ],
  });
}

test("leaving a patient out unticks only the included items of those documents and reports them", () => {
  const draft = scopeDraft();
  draft.medications[1] = { ...draft.medications[1], included: false };
  const result = excludeDocumentItems(draft, ["doc2"]);
  assert.deepEqual(result.changedIds.sort(), ["d2", "m1"]);
  assert.equal(result.draft.diagnoses[0].included, true);
  assert.equal(result.draft.diagnoses[1].included, false);
  assert.equal(result.draft.medications[0].included, false);
  assert.equal(result.draft.medications[1].included, false); // was already off, untouched
  assert.deepEqual(result.draft.diagnoses[1].manualFields, []); // not a doctor edit
  assert.equal(draft.diagnoses[1].included, true); // input not mutated
});

test("restoring puts back exactly the items that were left out, nothing else", () => {
  const draft = scopeDraft();
  const { draft: off, changedIds } = excludeDocumentItems(draft, ["doc2"]);
  const doctorUntick = { ...off, diagnoses: off.diagnoses.map((d) => d.id === "d1" ? { ...d, included: false } : d) };
  const restored = restoreItems(doctorUntick, changedIds);
  assert.equal(restored.diagnoses[1].included, true);
  assert.equal(restored.medications[0].included, true);
  assert.equal(restored.diagnoses[0].included, false); // the doctor's own untick stays
});

test("manual items without a source document are never left out", () => {
  const draft = scopeDraft();
  draft.diagnoses.push(newDiagnosis("manual-1"));
  const result = excludeDocumentItems(draft, ["doc1", "doc2"]);
  assert.equal(result.draft.diagnoses[2].included, true);
});
