import assert from "node:assert/strict";
import test from "node:test";
import { formatFinalText } from "../lib/approval-output.ts";
import { newDiagnosis, newMedication } from "../lib/review-draft.ts";

test("formats only selected edited clinical text, with qualifiers, units, instructions and sources", () => {
  const diagnosis = {
    ...newDiagnosis("d1"), name: "Possible condition", status: "suspected",
    dateDiagnosed: "approx. 2024", source: { documentName: "letter.pdf", page: 2 },
  };
  const medication = {
    ...newMedication("m1"), ingredient: "Example ingredient", strength: "5 mg/mL",
    dose: "1/2 mL", specialInstructions: "After meals\nAs directed",
    sourceWording: "Example wording 5 mg/mL", source: { documentName: "letter.pdf", page: 3 },
  };
  const excluded = { ...newDiagnosis("d2"), name: "Excluded condition", included: false };
  const result = formatFinalText({ diagnoses: [diagnosis, excluded], medications: [medication] });
  assert.match(result.diagnosesText, /Possible condition\nDate diagnosed: approx\. 2024\nStatus: suspected\nSource: letter\.pdf · page 2/);
  assert.doesNotMatch(result.combinedText, /Excluded condition/);
  assert.match(result.medicationsText, /Strength: 5 mg\/mL\nDose per administration: 1\/2 mL/);
  assert.match(result.medicationsText, /Special instructions: After meals\nAs directed/);
  assert.match(result.medicationsText, /Original wording: Example wording 5 mg\/mL/);
  assert.equal(result.combinedText, `Diagnoses\n${result.diagnosesText}\n\nMedications\n${result.medicationsText}`);
  assert.deepEqual(formatFinalText({ diagnoses: [excluded], medications: [] }), {
    diagnosesText: "", medicationsText: "", combinedText: "",
  });
  const wordingOnly = { ...newMedication("m2"), sourceWording: "Product as written, 10 mg daily" };
  assert.match(formatFinalText({ diagnoses: [], medications: [wordingOnly] }).medicationsText, /Original wording: Product as written, 10 mg daily/);
});
