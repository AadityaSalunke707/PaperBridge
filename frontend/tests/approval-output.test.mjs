import assert from "node:assert/strict";
import test from "node:test";
import { formatFinalText } from "../lib/approval-output.ts";
import { newDiagnosis, newMedication } from "../lib/review-draft.ts";

test("formats one copy-ready bullet per included entry without repeating technical labels", () => {
  const diagnosis = {
    ...newDiagnosis("d1"), name: "Possible condition", status: "suspected",
    dateDiagnosed: "approx. 2024",
    original: { text: "Possible condition, not yet confirmed" },
  };
  const medication = {
    ...newMedication("m1"), ingredient: "Example ingredient",
    dose: "1/2 mL", route: "oral", frequency: "twice daily",
    specialInstructions: "After meals\nAs directed",
    sourceWording: "Example wording 5 mg/mL",
  };
  const excluded = { ...newDiagnosis("d2"), name: "Excluded condition", included: false };
  const second = { ...newDiagnosis("d3"), name: "Another condition" };
  const result = formatFinalText({ diagnoses: [diagnosis, excluded, second], medications: [medication] });
  assert.equal(result.diagnosesText,
    "• Possible condition: not yet confirmed, suspected, approx. 2024\n• Another condition");
  assert.doesNotMatch(result.combinedText, /Excluded condition/);
  assert.equal(result.medicationsText,
    "• Example ingredient, Example wording 5 mg/mL: 1/2 mL; oral; twice daily; After meals As directed");
  assert.equal(result.combinedText, `Diagnoses\n${result.diagnosesText}\n\nMedications\n${result.medicationsText}`);
  assert.deepEqual(formatFinalText({ diagnoses: [excluded], medications: [] }), {
    diagnosesText: "", medicationsText: "", combinedText: "",
  });
  const wordingOnly = { ...newMedication("m2"), sourceWording: "Product as written, 10 mg daily" };
  assert.equal(formatFinalText({ diagnoses: [], medications: [wordingOnly] }).medicationsText, "• Product as written, 10 mg daily");
});

test("retains negation, strength and dose without guessing missing fields or merging diagnoses", () => {
  const diagnoses = [
    { ...newDiagnosis("d1"), name: "Schlafapnoe", original: { text: "Schlafapnoe: Verdacht, keine gesicherte Diagnose" } },
    { ...newDiagnosis("d2"), name: "Schlafapnoe", dateDiagnosed: "2020" },
  ];
  const medications = [
    { ...newMedication("m1"), ingredient: "Wirkstoff", sourceWording: "Wirkstoff 5 mg/mL", dose: "1/2 mL", route: "oral", frequency: "täglich" },
    { ...newMedication("m2"), ingredient: "Anderer Wirkstoff", specialInstructions: "nach Bedarf" },
  ];
  const result = formatFinalText({ diagnoses, medications });
  assert.equal(result.diagnosesText, "• Schlafapnoe: Verdacht, keine gesicherte Diagnose\n• Schlafapnoe: 2020");
  assert.equal(result.medicationsText, "• Wirkstoff, 5 mg/mL: 1/2 mL; oral; täglich\n• Anderer Wirkstoff: nach Bedarf");
  assert.doesNotMatch(result.medicationsText, /dose|route|frequency|Original wording/i);
});

test("does not repeat an already expressed status, pipe-separated values, or technical labels", () => {
  const diagnosis = {
    ...newDiagnosis("d1"), name: "Schlafapnoe",
    statusText: "Verdacht, keine gesicherte Diagnose",
    original: { text: "Schlafapnoe: Verdacht, keine gesicherte Diagnose; Verdacht, keine gesicherte Diagnose" },
  };
  const medication = {
    ...newMedication("m1"), ingredient: "Wirkstoff", sourceWording: "Wirkstoff 5 mg | täglich | Genannt: nach Bedarf",
    dose: "1 Tablette", frequency: "täglich",
  };
  const result = formatFinalText({ diagnoses: [diagnosis], medications: [medication] });
  assert.equal(result.diagnosesText, "• Schlafapnoe: Verdacht, keine gesicherte Diagnose");
  assert.equal(result.medicationsText, "• Wirkstoff, 5 mg: 1 Tablette; täglich; nach Bedarf");
});
