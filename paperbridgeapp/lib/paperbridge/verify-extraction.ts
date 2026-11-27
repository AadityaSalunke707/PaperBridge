import {
  ocrUncertaintyPattern as OCR_MARKER,
  type DischargeExtraction,
  type EvidenceEntry,
  type MedicationEntry,
} from "./extract-discharge-letter.ts";

/**
 * Deterministic verification layer (the "second check").
 *
 * It does NOT call any model. It applies fixed safety rules to what the
 * OCR + parser produced and marks every field as:
 *   - "ok"     : passed all rules
 *   - "unsure" : present, but a rule says a human must confirm it
 *   - "empty"  : nothing was found; a human must fill it or confirm none
 *
 * Principles (human oversight, data minimisation, no silent assumptions):
 *   - never infer or "fix" a value; only flag it
 *   - absence is never interpreted as "none" (e.g. no allergy found does
 *     not mean no allergies)
 *   - no patient data is logged or sent anywhere from this module
 */

export type FieldStatus = "ok" | "unsure" | "empty";

export type RuleCode =
  | "SECTION_EMPTY"
  | "OCR_UNCERTAIN"
  | "TOO_SHORT"
  | "NO_LETTERS"
  | "TOO_LONG"
  | "MISSING_VALUE"
  | "STRENGTH_UNIT"
  | "STRENGTH_RANGE"
  | "SCHEDULE_RANGE"
  | "DUPLICATE_MEDICATION"
  | "ALLERGY_CONFLICT";

export interface VerifiedField {
  /** Stable id, e.g. "diagnoses-0" or "medications-2-strength". */
  id: string;
  label: string;
  /** Empty string when status is "empty". */
  value: string;
  status: FieldStatus;
  /** Why a human must look at it. Empty when status is "ok". */
  reasons: string[];
  codes: RuleCode[];
  page: number | null;
  /** Original text this value was derived from, for the reviewer. */
  source: string | null;
}

export interface VerifiedMedication {
  id: string;
  page: number | null;
  source: string | null;
  substance: VerifiedField;
  strength: VerifiedField;
  schedule: VerifiedField;
}

export interface VerifiedExtraction {
  diagnoses: VerifiedField[];
  allergies: VerifiedField[];
  medications: VerifiedMedication[];
  /** General notices from the extractor (kept as-is). */
  flags: string[];
  pageCount: number;
  summary: {
    total: number;
    ok: number;
    unsure: number;
    empty: number;
    /** True when at least one field needs a human decision. */
    needsReview: boolean;
  };
}

// ---- Tunable rule limits (single place, easy to review) ----------------
export const RULE_LIMITS = {
  minTextLength: 3,
  maxDiagnosisLength: 250,
  maxAllergyLength: 150,
  maxSubstanceLength: 80,
  /** Largest single oral dose treated as plausible without confirmation. */
  maxStrengthMg: 5000,
  /** Largest per-time-of-day unit count treated as plausible. */
  maxDosesPerSlot: 4,
} as const;

/** Explicit "no allergy" statements are a real answer, not a gap. */
const EXPLICIT_NO_ALLERGY =
  /^(?:keine(?:\s+bekannten?)?(?:\s+(?:arzneimittel)?allergien?)?|nka|nkda|nkma|no known (?:drug )?allergies)(?:\s+bekannt)?\.?$/i;

const ALLERGY_STOPWORDS = new Set([
  "allergie",
  "allergien",
  "keine",
  "bekannt",
  "bekannte",
  "bekannten",
  "unverträglichkeit",
  "unverträglichkeiten",
  "reaktion",
  "reaktionen",
  "gegen",
  "auf",
  "und",
]);

function makeField(input: {
  id: string;
  label: string;
  value: string | null;
  page: number | null;
  source: string | null;
  issues: Array<{ code: RuleCode; reason: string }>;
  emptyReason?: string;
}): VerifiedField {
  const value = (input.value ?? "").trim();
  if (!value) {
    return {
      id: input.id,
      label: input.label,
      value: "",
      status: "empty",
      reasons: [input.emptyReason ?? `${input.label} was not found.`],
      codes: ["MISSING_VALUE"],
      page: input.page,
      source: input.source,
    };
  }
  const unsure = input.issues.length > 0;
  return {
    id: input.id,
    label: input.label,
    value,
    status: unsure ? "unsure" : "ok",
    reasons: input.issues.map((issue) => issue.reason),
    codes: input.issues.map((issue) => issue.code),
    page: input.page,
    source: input.source,
  };
}

function textIssues(
  text: string,
  maxLength: number,
): Array<{ code: RuleCode; reason: string }> {
  const issues: Array<{ code: RuleCode; reason: string }> = [];
  if (OCR_MARKER.test(text)) {
    issues.push({
      code: "OCR_UNCERTAIN",
      reason: "The scan was unclear for part of this text. Check the original.",
    });
  }
  if (!/\p{L}/u.test(text)) {
    issues.push({
      code: "NO_LETTERS",
      reason: "Contains no readable words. Check the original.",
    });
  } else if (text.replace(/[^\p{L}]/gu, "").length < RULE_LIMITS.minTextLength) {
    issues.push({
      code: "TOO_SHORT",
      reason: "Very short; it may be cut off or misread.",
    });
  }
  if (text.length > maxLength) {
    issues.push({
      code: "TOO_LONG",
      reason: "Unusually long; it may contain more than one entry.",
    });
  }
  return issues;
}

function verifyTextEntries(
  section: "diagnoses" | "allergies",
  label: string,
  entries: EvidenceEntry[],
  maxLength: number,
  emptyReason: string,
): VerifiedField[] {
  if (entries.length === 0) {
    return [
      {
        id: `${section}-0`,
        label,
        value: "",
        status: "empty",
        reasons: [emptyReason],
        codes: ["SECTION_EMPTY"],
        page: null,
        source: null,
      },
    ];
  }
  return entries.map((entry, index) => {
    const issues =
      section === "allergies" && EXPLICIT_NO_ALLERGY.test(entry.text.trim())
        ? []
        : textIssues(entry.text, maxLength);
    return makeField({
      id: `${section}-${index}`,
      label,
      value: entry.text,
      page: entry.page,
      source: entry.text,
      issues,
    });
  });
}

function parseStrengthMg(strength: string): number | null {
  const match = strength.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function scheduleSlots(schedule: string): number[] | null {
  if (!/\d/.test(schedule)) return null; // e.g. "bei Bedarf"
  return schedule.split(/\s*[-–]\s*/).map((part) => Number(part));
}

function allergyTokens(allergies: EvidenceEntry[]): string[] {
  const tokens = new Set<string>();
  for (const entry of allergies) {
    if (EXPLICIT_NO_ALLERGY.test(entry.text.trim())) continue;
    for (const raw of entry.text.toLocaleLowerCase("de-DE").split(/[^\p{L}]+/u)) {
      if (raw.length >= 4 && !ALLERGY_STOPWORDS.has(raw)) tokens.add(raw);
    }
  }
  return [...tokens];
}

function verifyMedications(
  medications: MedicationEntry[],
  allergies: EvidenceEntry[],
): VerifiedMedication[] {
  const tokens = allergyTokens(allergies);
  const seen = new Map<string, number>();
  for (const medication of medications) {
    const key = medication.substance?.toLocaleLowerCase("de-DE").trim();
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  }

  return medications.map((medication, index) => {
    const id = `medications-${index}`;
    const source = medication.text;
    const page = medication.page;

    // Substance
    const substanceIssues = textIssues(
      medication.substance ?? "",
      RULE_LIMITS.maxSubstanceLength,
    );
    const key = medication.substance?.toLocaleLowerCase("de-DE").trim();
    if (key && (seen.get(key) ?? 0) > 1) {
      substanceIssues.push({
        code: "DUPLICATE_MEDICATION",
        reason: "Listed more than once. Check for a duplicate or a dose change.",
      });
    }
    if (key && tokens.some((token) => key.includes(token))) {
      substanceIssues.push({
        code: "ALLERGY_CONFLICT",
        reason:
          "Matches an entry in the allergy list. Confirm this is safe before use.",
      });
    }

    // Strength
    const strengthIssues: Array<{ code: RuleCode; reason: string }> = [];
    if (medication.strengthMg) {
      if (OCR_MARKER.test(medication.strengthMg)) {
        strengthIssues.push({
          code: "OCR_UNCERTAIN",
          reason: "The scan was unclear here. Check the original.",
        });
      }
      const mg = parseStrengthMg(medication.strengthMg);
      if (mg === null || mg <= 0 || mg > RULE_LIMITS.maxStrengthMg) {
        strengthIssues.push({
          code: "STRENGTH_RANGE",
          reason: "The strength looks implausible. Check the original.",
        });
      }
    }

    // Schedule
    const scheduleIssues: Array<{ code: RuleCode; reason: string }> = [];
    if (medication.schedule) {
      const slots = scheduleSlots(medication.schedule);
      if (
        slots &&
        slots.some(
          (n) => !Number.isFinite(n) || n > RULE_LIMITS.maxDosesPerSlot,
        )
      ) {
        scheduleIssues.push({
          code: "SCHEDULE_RANGE",
          reason: "The schedule looks implausible. Check the original.",
        });
      }
    }

    return {
      id,
      page,
      source,
      substance: makeField({
        id: `${id}-substance`,
        label: "Medication",
        value: medication.substance,
        page,
        source,
        issues: substanceIssues,
        emptyReason: "No medication name was found.",
      }),
      strength: makeField({
        id: `${id}-strength`,
        label: "Strength",
        value: medication.strengthMg,
        page,
        source,
        issues: strengthIssues,
        emptyReason:
          "No strength in mg was found. Other units (µg, g, IE, ml) are not read automatically.",
      }),
      schedule: makeField({
        id: `${id}-schedule`,
        label: "Schedule",
        value: medication.schedule,
        page,
        source,
        issues: scheduleIssues,
        emptyReason: "No dosing schedule was found.",
      }),
    };
  });
}

export function allFields(result: VerifiedExtraction): VerifiedField[] {
  return [
    ...result.diagnoses,
    ...result.allergies,
    ...result.medications.flatMap((m) => [m.substance, m.strength, m.schedule]),
  ];
}

export function verifyExtraction(
  extraction: DischargeExtraction,
): VerifiedExtraction {
  const diagnoses = verifyTextEntries(
    "diagnoses",
    "Diagnosis",
    extraction.diagnoses,
    RULE_LIMITS.maxDiagnosisLength,
    "No diagnosis was detected. Enter it or confirm there is none.",
  );
  const allergies = verifyTextEntries(
    "allergies",
    "Allergy",
    extraction.allergies,
    RULE_LIMITS.maxAllergyLength,
    "No allergy information was detected. This does not mean there are no allergies.",
  );

  // Medications: an empty list is a gap too, never "no medication".
  const medications = verifyMedications(
    extraction.medications,
    extraction.allergies,
  );
  if (medications.length === 0) {
    const missing = (suffix: string, label: string): VerifiedField => ({
      id: `medications-0-${suffix}`,
      label,
      value: "",
      status: "empty",
      reasons: ["No medication was detected. Enter it or confirm there is none."],
      codes: ["SECTION_EMPTY"],
      page: null,
      source: null,
    });
    medications.push({
      id: "medications-0",
      page: null,
      source: null,
      substance: missing("substance", "Medication"),
      strength: missing("strength", "Strength"),
      schedule: missing("schedule", "Schedule"),
    });
  }

  const result: VerifiedExtraction = {
    diagnoses,
    allergies,
    medications,
    flags: extraction.flags,
    pageCount: extraction.pageCount,
    summary: { total: 0, ok: 0, unsure: 0, empty: 0, needsReview: false },
  };

  for (const field of allFields(result)) {
    result.summary.total += 1;
    result.summary[field.status] += 1;
  }
  result.summary.needsReview =
    result.summary.unsure > 0 || result.summary.empty > 0;
  return result;
}
