import assert from "node:assert/strict";
import test from "node:test";
import { formatFinalText } from "../lib/approval-output.ts";
import { draftForPatientGroup, newDiagnosis, newMedication } from "../lib/review-draft.ts";

test("each patient summary and copy text contains only assigned source documents", () => {
  const draft = {
    diagnoses: [
      { ...newDiagnosis("a"), name: "Diagnosis A", origin: "extracted", source: { documentId: "doc-a" } },
      { ...newDiagnosis("b"), name: "Diagnosis B", origin: "extracted", source: { documentId: "doc-b" } },
      { ...newDiagnosis("unknown"), name: "Unassigned diagnosis", origin: "extracted", source: { documentId: "doc-unknown" } },
      { ...newDiagnosis("manual-a"), name: "Added for A", origin: "manual", source: { patientGroupKey: "patient-a" } },
    ],
    medications: [
      { ...newMedication("med-a"), ingredient: "Medicine A", origin: "extracted", source: { documentId: "doc-a" } },
      { ...newMedication("med-b"), ingredient: "Medicine B", origin: "extracted", source: { documentId: "doc-b" } },
    ],
  };
  const a = formatFinalText(draftForPatientGroup(draft, "patient-a", ["doc-a"]));
  const b = formatFinalText(draftForPatientGroup(draft, "patient-b", ["doc-b"]));
  assert.equal(a.combinedText, "Diagnoses\n• Diagnosis A\n• Added for A\n\nMedications\n• Medicine A");
  assert.equal(b.combinedText, "Diagnoses\n• Diagnosis B\n\nMedications\n• Medicine B");
  assert.doesNotMatch(`${a.combinedText}\n${b.combinedText}`, /Unassigned diagnosis/);

  // Moving a document to another proposed group changes only that group's output.
  const moved = formatFinalText(draftForPatientGroup(draft, "patient-a", ["doc-a", "doc-b"]));
  assert.match(moved.combinedText, /Diagnosis B/);
  assert.match(moved.combinedText, /Medicine B/);
});
