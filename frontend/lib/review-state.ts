import type {
  FieldEdit,
  ReviewData,
  VerifiedField,
} from "@/types/extraction";

/** Pure helpers for the review screen. No React, no I/O. */

export type EditMap = Record<string, FieldEdit | undefined>;

export function medicationFields(data: ReviewData): VerifiedField[] {
  return data.medications.flatMap((m) => [m.substance, m.strength, m.schedule]);
}

export function allReviewFields(data: ReviewData): VerifiedField[] {
  return [...data.diagnoses, ...data.allergies, ...medicationFields(data)];
}

export function currentValue(field: VerifiedField, edits: EditMap): string {
  return edits[field.id]?.value ?? field.value;
}

/** A field is red until a human has resolved it. */
export function needsAttention(field: VerifiedField, edits: EditMap): boolean {
  if (field.status === "ok") return false;
  return !edits[field.id]?.resolved;
}

export function countOpen(data: ReviewData, edits: EditMap): number {
  return allReviewFields(data).filter((f) => needsAttention(f, edits)).length;
}

/** Editing rule: a non-empty typed value resolves; clearing re-opens. */
export function applyTyping(
  field: VerifiedField,
  edits: EditMap,
  value: string,
): EditMap {
  const trimmed = value.trim();
  const changed = trimmed !== field.value.trim();
  return {
    ...edits,
    [field.id]: { value, resolved: trimmed.length > 0 && changed },
  };
}

/** "Looks correct" for unsure fields; "Nothing to add" for empty ones. */
export function applyConfirm(field: VerifiedField, edits: EditMap): EditMap {
  return {
    ...edits,
    [field.id]: { value: edits[field.id]?.value ?? field.value, resolved: true },
  };
}

export function applyReset(field: VerifiedField, edits: EditMap): EditMap {
  const next = { ...edits };
  delete next[field.id];
  return next;
}

/** Plain-text summary of the reviewed data, for copying. */
export function buildSummaryText(data: ReviewData, edits: EditMap): string {
  const list = (title: string, fields: VerifiedField[]) => {
    const values = fields
      .map((f) => currentValue(f, edits).trim())
      .filter(Boolean);
    return `${title}:\n${values.length ? values.map((v) => `- ${v}`).join("\n") : "- (none recorded)"}`;
  };
  const meds = data.medications
    .map((m) =>
      [m.substance, m.strength, m.schedule]
        .map((f) => currentValue(f, edits).trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean);
  return [
    list("Diagnoses", data.diagnoses),
    list("Allergies", data.allergies),
    `Medications:\n${meds.length ? meds.map((v) => `- ${v}`).join("\n") : "- (none recorded)"}`,
  ].join("\n\n");
}
