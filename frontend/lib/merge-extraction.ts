import type {
  FieldStatus,
  ReviewData,
  VerifiedField,
  VerifiedMedication,
} from "@/types/extraction";

/**
 * Runtime validation of the backend response and merging of
 * per-document results. Pure: no I/O, no framework imports.
 */

const STATUSES: ReadonlySet<string> = new Set(["ok", "unsure", "empty"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function parseField(v: unknown): VerifiedField | null {
  if (!isRecord(v)) return null;
  if (
    typeof v.id !== "string" ||
    typeof v.label !== "string" ||
    typeof v.value !== "string" ||
    typeof v.status !== "string" ||
    !STATUSES.has(v.status) ||
    !Array.isArray(v.reasons)
  ) {
    return null;
  }
  return {
    id: v.id,
    label: v.label,
    value: v.value,
    status: v.status as FieldStatus,
    reasons: v.reasons.filter((r): r is string => typeof r === "string"),
    codes: Array.isArray(v.codes)
      ? v.codes.filter((c): c is string => typeof c === "string")
      : [],
    page: typeof v.page === "number" ? v.page : null,
    source: typeof v.source === "string" ? v.source : null,
  };
}

function parseFields(v: unknown): VerifiedField[] | null {
  if (!Array.isArray(v)) return null;
  const out: VerifiedField[] = [];
  for (const item of v) {
    const field = parseField(item);
    if (!field) return null;
    out.push(field);
  }
  return out;
}

function parseMedications(v: unknown): VerifiedMedication[] | null {
  if (!Array.isArray(v)) return null;
  const out: VerifiedMedication[] = [];
  for (const item of v) {
    if (!isRecord(item) || typeof item.id !== "string") return null;
    const substance = parseField(item.substance);
    const strength = parseField(item.strength);
    const schedule = parseField(item.schedule);
    if (!substance || !strength || !schedule) return null;
    out.push({
      id: item.id,
      page: typeof item.page === "number" ? item.page : null,
      source: typeof item.source === "string" ? item.source : null,
      substance,
      strength,
      schedule,
    });
  }
  return out;
}

export type SingleResult = {
  diagnoses: VerifiedField[];
  allergies: VerifiedField[];
  medications: VerifiedMedication[];
  flags: string[];
};

/** Validate the backend body; null means "unexpected shape". */
export function parseVerification(body: unknown): SingleResult | null {
  if (!isRecord(body) || !isRecord(body.verification)) return null;
  const v = body.verification;
  const diagnoses = parseFields(v.diagnoses);
  const allergies = parseFields(v.allergies);
  const medications = parseMedications(v.medications);
  if (!diagnoses || !allergies || !medications) return null;
  const flags = Array.isArray(v.flags)
    ? v.flags.filter((f): f is string => typeof f === "string")
    : [];
  return { diagnoses, allergies, medications, flags };
}

const isPlaceholder = (f: VerifiedField) => f.codes.includes("SECTION_EMPTY");

function tag(field: VerifiedField, docIndex: number, name: string): VerifiedField {
  return { ...field, id: `d${docIndex}-${field.id}`, document: name };
}

/**
 * Merge per-document results. A section only keeps its "nothing found"
 * placeholder when no document supplied real entries for it.
 */
export function mergeResults(
  results: Array<{ name: string; result: SingleResult }>,
): ReviewData {
  const diagnoses: VerifiedField[] = [];
  const allergies: VerifiedField[] = [];
  const medications: VerifiedMedication[] = [];
  const flags: string[] = [];
  let diagnosisPlaceholder: VerifiedField | null = null;
  let allergyPlaceholder: VerifiedField | null = null;
  let medicationPlaceholder: VerifiedMedication | null = null;

  results.forEach(({ name, result }, i) => {
    for (const f of result.diagnoses) {
      if (isPlaceholder(f)) diagnosisPlaceholder ??= tag(f, i, name);
      else diagnoses.push(tag(f, i, name));
    }
    for (const f of result.allergies) {
      if (isPlaceholder(f)) allergyPlaceholder ??= tag(f, i, name);
      else allergies.push(tag(f, i, name));
    }
    for (const m of result.medications) {
      const tagged: VerifiedMedication = {
        ...m,
        id: `d${i}-${m.id}`,
        substance: tag(m.substance, i, name),
        strength: tag(m.strength, i, name),
        schedule: tag(m.schedule, i, name),
      };
      if (isPlaceholder(m.substance)) medicationPlaceholder ??= tagged;
      else medications.push(tagged);
    }
    flags.push(...result.flags);
  });

  if (diagnoses.length === 0 && diagnosisPlaceholder) diagnoses.push(diagnosisPlaceholder);
  if (allergies.length === 0 && allergyPlaceholder) allergies.push(allergyPlaceholder);
  if (medications.length === 0 && medicationPlaceholder) medications.push(medicationPlaceholder);

  return {
    diagnoses,
    allergies,
    medications,
    flags: [...new Set(flags)],
    documentCount: results.length,
  };
}

