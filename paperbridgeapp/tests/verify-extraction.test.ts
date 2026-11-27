import assert from "node:assert/strict";
import { test } from "node:test";

import { extractDischargeLetter } from "../lib/paperbridge/extract-discharge-letter.ts";
import { allFields, verifyExtraction } from "../lib/paperbridge/verify-extraction.ts";

const run = (markdown: string) =>
  verifyExtraction(extractDischargeLetter([{ markdown }]));

test("clean letter has no red fields", () => {
  const r = run(
    "## Diagnosen\n- Arterielle Hypertonie\n## Medikation\n- Ramipril 5 mg 1-0-1\n## Allergien\n- Penicillin",
  );
  assert.equal(r.summary.needsReview, false);
  assert.equal(r.summary.unsure + r.summary.empty, 0);
});

test("empty sections become empty fields, never 'none'", () => {
  const r = run("Irgendein Text ohne Abschnitte");
  assert.equal(r.diagnoses[0].status, "empty");
  assert.equal(r.allergies[0].status, "empty");
  assert.equal(r.medications[0].substance.status, "empty");
  assert.equal(r.summary.needsReview, true);
});

test("explicit 'keine bekannten Allergien' is a real answer", () => {
  const r = run("## Allergien\nKeine bekannten Allergien");
  assert.equal(r.allergies[0].status, "ok");
});

test("OCR marker inside text is flagged unsure", () => {
  const r = run("## Diagnosen\n- Diabetes mell�tus");
  assert.equal(r.diagnoses[0].status, "unsure");
  assert.ok(r.diagnoses[0].codes.includes("OCR_UNCERTAIN"));
});

test("medication missing strength/schedule is red, not inferred", () => {
  const r = run("## Medikation\n- Metformin");
  const m = r.medications[0];
  assert.equal(m.substance.status, "ok");
  assert.equal(m.strength.status, "empty");
  assert.equal(m.schedule.status, "empty");
});

test("implausible strength and schedule are unsure", () => {
  const r = run("## Medikation\n- Metformin 50000 mg 9-0-1");
  const m = r.medications[0];
  assert.equal(m.strength.status, "unsure");
  assert.equal(m.schedule.status, "unsure");
});

test("duplicate medications are flagged", () => {
  const r = run("## Medikation\n- Ramipril 5 mg 1-0-0\n- Ramipril 10 mg 1-0-0");
  assert.ok(r.medications.every((m) => m.substance.codes.includes("DUPLICATE_MEDICATION")));
});

test("medication matching a listed allergy is flagged", () => {
  const r = run("## Allergien\n- Penicillin\n## Medikation\n- Penicillin V 1000 mg 1-1-1");
  assert.ok(r.medications[0].substance.codes.includes("ALLERGY_CONFLICT"));
});

test("summary counts match fields", () => {
  const r = run("## Diagnosen\n- X\n## Medikation\n- Metformin");
  const fields = allFields(r);
  assert.equal(r.summary.total, fields.length);
  assert.equal(r.summary.ok + r.summary.unsure + r.summary.empty, fields.length);
});
