import assert from "node:assert/strict";
import { test } from "node:test";

import { mergeResults, parseVerification } from "../lib/merge-extraction.ts";
import {
  applyConfirm,
  applyReset,
  applyTyping,
  countOpen,
} from "../lib/review-state.ts";

const field = (id: string, status: "ok" | "unsure" | "empty", codes: string[] = [], value = "x") => ({
  id, label: "L", value: status === "empty" ? "" : value, status,
  reasons: status === "ok" ? [] : ["r"], codes, page: 1, source: null,
});
const med = (id: string, placeholder = false) => ({
  id, page: null, source: null,
  substance: field(`${id}-s`, placeholder ? "empty" : "ok", placeholder ? ["SECTION_EMPTY"] : []),
  strength: field(`${id}-t`, "ok"), schedule: field(`${id}-c`, "ok"),
});
const single = (d: ReturnType<typeof field>[], a: ReturnType<typeof field>[], m: ReturnType<typeof med>[]) =>
  ({ diagnoses: d, allergies: a, medications: m, flags: ["f"] });

test("parseVerification rejects bad shapes", () => {
  assert.equal(parseVerification(null), null);
  assert.equal(parseVerification({ verification: { diagnoses: "no" } }), null);
  assert.equal(
    parseVerification({ verification: { diagnoses: [{ id: 1 }], allergies: [], medications: [] } }),
    null,
  );
  assert.equal(
    parseVerification({ verification: { diagnoses: [field("a", "bogus" as never)], allergies: [], medications: [] } }),
    null,
  );
});

test("parseVerification accepts a valid body", () => {
  const r = parseVerification({ verification: { ...single([field("d", "ok")], [], [med("m")]) } });
  assert.ok(r);
  assert.equal(r.diagnoses.length, 1);
});

test("merge drops placeholders when another document has real entries", () => {
  const ph = field("allergies-0", "empty", ["SECTION_EMPTY"]);
  const merged = mergeResults([
    { name: "a.pdf", result: single([field("d0", "ok")], [ph], [med("m0", true)]) },
    { name: "b.pdf", result: single([], [field("al0", "ok")], [med("m1")]) },
  ]);
  assert.equal(merged.allergies.length, 1);
  assert.equal(merged.allergies[0].status, "ok");
  assert.equal(merged.medications.length, 1);
  assert.equal(merged.documentCount, 2);
  assert.deepEqual(merged.flags, ["f"]);
});

test("merge keeps a single placeholder when nothing was found anywhere", () => {
  const ph = field("allergies-0", "empty", ["SECTION_EMPTY"]);
  const merged = mergeResults([
    { name: "a", result: single([], [ph], [med("m", true)]) },
    { name: "b", result: single([], [ph], [med("m", true)]) },
  ]);
  assert.equal(merged.allergies.length, 1);
  assert.equal(merged.medications.length, 1);
});

test("merged ids are unique across documents", () => {
  const merged = mergeResults([
    { name: "a", result: single([field("diagnoses-0", "ok")], [], [med("m")]) },
    { name: "b", result: single([field("diagnoses-0", "ok")], [], [med("m")]) },
  ]);
  const ids = merged.diagnoses.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("review state: red until resolved, typing/clearing/confirm/undo", () => {
  const u = field("u", "unsure", [], "Metformin");
  const e = field("e", "empty");
  const data = { diagnoses: [u, e], allergies: [], medications: [], flags: [], documentCount: 1 };
  let edits = {};
  assert.equal(countOpen(data, edits), 2);

  edits = applyTyping(e, edits, "Asthma");
  assert.equal(countOpen(data, edits), 1);
  edits = applyTyping(e, edits, "   "); // cleared -> reopens
  assert.equal(countOpen(data, edits), 2);

  edits = applyTyping(u, edits, "Metformin"); // unchanged typing does not resolve
  assert.equal(countOpen(data, edits), 2);
  edits = applyConfirm(u, edits);
  assert.equal(countOpen(data, edits), 1);
  edits = applyReset(u, edits);
  assert.equal(countOpen(data, edits), 2);
});

test("ok fields are never red", () => {
  const data = { diagnoses: [field("o", "ok")], allergies: [], medications: [], flags: [], documentCount: 1 };
  assert.equal(countOpen(data, {}), 0);
});
