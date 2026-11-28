import assert from "node:assert/strict";
import test from "node:test";

import {
  analyzePatientScope,
  comparePatientNames,
  documentsOutsidePatient,
  extractPatientName,
  type PatientIdentityDocument,
} from "./patient-identity";

test("extracts a patient name from an explicitly labeled line", () => {
  assert.deepEqual(
    extractPatientName([{ markdown: "Patientin: Erika Mustermann" }]),
    { name: "Erika Mustermann", page: 1 },
  );
});

test("accepts a patient-qualified name label, not a generic name label", () => {
  assert.deepEqual(
    extractPatientName([
      { markdown: "Name des Patienten: Max Mustermann\nName: Dr. Beispiel" },
    ]),
    { name: "Max Mustermann", page: 1 },
  );
  assert.equal(
    extractPatientName([{ markdown: "Name: Max Mustermann" }]),
    null,
  );
});

test("extracts a patient name from a markdown table", () => {
  assert.deepEqual(
    extractPatientName([{ markdown: "| **Patient** | Max Mustermann |" }]),
    { name: "Max Mustermann", page: 1 },
  );
});

test("extracts a patient name from a German discharge-letter subject line", () => {
  assert.deepEqual(
    extractPatientName([
      {
        markdown:
          "Entlassbrief – Frau Erika Beispiel, geb. 19.11.1959, Musterweg 15",
      },
    ]),
    { name: "Erika Beispiel", page: 1 },
  );
});

test("extracts a patient name from a patient-specific narrative", () => {
  assert.deepEqual(
    extractPatientName([
      {
        markdown:
          "Wir berichten über Ihre Patientin Frau Erika Beispiel, die sich in Behandlung befand.",
      },
    ]),
    { name: "Erika Beispiel", page: 1 },
  );
});

test("does not choose between conflicting patient-name labels", () => {
  assert.equal(
    extractPatientName([
      { markdown: "Patient: Erika Mustermann\nPatientin: Anna Beispiel" },
    ]),
    null,
  );
});

test("does not infer a name from unlabeled text or unreadable values", () => {
  assert.equal(
    extractPatientName([
      { markdown: "Erika Mustermann\nPatient: [unleserlich]" },
    ]),
    null,
  );
});

test("flags different names as a possible patient mismatch", () => {
  const comparison = comparePatientNames([
    identityDocument("doc-1", "letter-a.pdf", "Anna Beispiel"),
    identityDocument("doc-2", "letter-b.pdf", "Erika Mustermann"),
  ]);

  assert.equal(comparison.status, "possible-mismatch");
  assert.match(comparison.note, /Possible patient mismatch/);
});

test("matching names are not presented as identity verification", () => {
  const comparison = comparePatientNames([
    identityDocument("doc-1", "letter-a.pdf", "Erika Mustermann"),
    identityDocument("doc-2", "letter-b.pdf", "Mustermann, Erika"),
  ]);

  assert.equal(comparison.status, "names-agree");
  assert.match(comparison.note, /does not confirm identity/);
});

test("flags missing names as unverified", () => {
  const comparison = comparePatientNames([
    identityDocument("doc-1", "letter-a.pdf", "Anna Beispiel"),
    {
      documentId: "doc-2",
      documentName: "letter-b.pdf",
      status: "processed",
      patientName: null,
    },
  ]);

  assert.equal(comparison.status, "unverified");
  assert.match(comparison.note, /unverified/);
});

test("the patient with the most documents is the main patient; the others are flagged", () => {
  const scope = analyzePatientScope([
    identityDocument("d1", "a.pdf", "Walter Brunnhuber"),
    identityDocument("d2", "b.pdf", "Brunnhuber, Walter"),
    identityDocument("d3", "c.pdf", "Anton Sedlmair"),
  ]);

  assert.equal(scope.needsChoice, true);
  assert.equal(scope.mainName, "Walter Brunnhuber");
  assert.deepEqual(scope.flaggedDocumentIds, ["d3"]);
  assert.deepEqual(scope.groups.map((g) => g.documentIds), [["d1", "d2"], ["d3"]]);
});

test("a tie has no main patient and flags every document that has a name", () => {
  const scope = analyzePatientScope([
    identityDocument("d1", "a.pdf", "Walter Brunnhuber"),
    identityDocument("d2", "b.pdf", "Anton Sedlmair"),
  ]);

  assert.equal(scope.needsChoice, true);
  assert.equal(scope.mainName, null);
  assert.deepEqual(scope.flaggedDocumentIds, ["d1", "d2"]);
});

test("one patient, one document, or agreeing names need no choice", () => {
  assert.equal(analyzePatientScope([]).needsChoice, false);
  assert.equal(analyzePatientScope([identityDocument("d1", "a.pdf", "Erika Mustermann")]).needsChoice, false);
  const agree = analyzePatientScope([
    identityDocument("d1", "a.pdf", "Erika Mustermann"),
    identityDocument("d2", "b.pdf", "Mustermann, Erika"),
  ]);
  assert.equal(agree.needsChoice, false);
  assert.deepEqual(agree.flaggedDocumentIds, []);
});

test("documents without a readable name are never counted as another patient", () => {
  const scope = analyzePatientScope([
    identityDocument("d1", "a.pdf", "Erika Mustermann"),
    { documentId: "d2", documentName: "b.pdf", status: "processed", patientName: null },
    { documentId: "d3", documentName: "c.pdf", status: "failed", patientName: null },
  ]);

  assert.equal(scope.needsChoice, false);
  assert.deepEqual(scope.flaggedDocumentIds, []);
  assert.deepEqual(scope.unreadDocumentIds, ["d2", "d3"]);
});

test("choosing one patient leaves out every named document of the others, but keeps unread ones", () => {
  const scope = analyzePatientScope([
    identityDocument("d1", "a.pdf", "Walter Brunnhuber"),
    identityDocument("d2", "b.pdf", "Walter Brunnhuber"),
    identityDocument("d3", "c.pdf", "Anton Sedlmair"),
    { documentId: "d4", documentName: "d.pdf", status: "processed", patientName: null },
  ]);

  assert.deepEqual(documentsOutsidePatient(scope, scope.groups[0].key), ["d3"]);
  assert.deepEqual(documentsOutsidePatient(scope, scope.groups[1].key), ["d1", "d2"]);
  assert.deepEqual(documentsOutsidePatient(scope, "unknown-key"), []);
});

function identityDocument(
  documentId: string,
  documentName: string,
  name: string,
): PatientIdentityDocument {
  return {
    documentId,
    documentName,
    status: "processed",
    patientName: { name, page: 1 },
  };
}
