export interface OcrPage {
  markdown: string;
}

export interface EvidenceEntry {
  text: string;
  page: number;
}

export interface MedicationEntry extends EvidenceEntry {
  substance: string | null;
  strengthMg: string | null;
  schedule: string | null;
}

export interface DischargeExtraction {
  diagnoses: EvidenceEntry[];
  allergies: EvidenceEntry[];
  medications: MedicationEntry[];
  flags: string[];
  pageCount: number;
}

type SectionName = "diagnoses" | "medications" | "allergies";

const sectionHeaders: Array<{ name: SectionName; pattern: RegExp }> = [
  {
    name: "diagnoses",
    pattern:
      /^(?:(?:entlass(?:ungs?)?)\s*)?(?:(?:haupt|neben)\s*)?diagnosen?(?:\s+bei\s+(?:aufnahme|entlassung))?$/i,
  },
  {
    name: "medications",
    pattern:
      /^(?:(?:entlass(?:ungs?)?|dauer|aktuelle?)\s*)?(?:medikation|medikamente?|arzneimittel|medikationsplan|medikamentenplan|medikamentöse\s+therapie)(?:\s+bei\s+entlassung)?$/i,
  },
  {
    name: "allergies",
    pattern:
      /^(?:arzneimittel)?allergien?(?:\s+und\s+unverträglichkeiten?)?$|^unverträglichkeiten?$/i,
  },
];

export const ocrUncertaintyPattern =
  /\b(?:unreadable|illegible|unclear|uncertain|unleserlich|unklar|unsicher|nicht lesbar|nicht erkennbar)\b|�/i;
const uncertaintyMarkerOnlyPattern =
  /^\s*(?:[\[({]\s*)?(?:unreadable|illegible|unclear|uncertain|unleserlich|unklar|unsicher|nicht\s+lesbar|nicht\s+erkennbar|�)(?:\s*[\])}])?\s*[.!?]?\s*$/i;
const medicationAbsencePattern =
  /^keine\s+(?:(?:bekannt(?:e|en)?|aktuell(?:e|en)?|dauerhaft(?:e|en)?|regelmäßig(?:e|en)?)\s+)?(?:medikamente?|medikation|dauer(?:medikation)?|arzneimittel)\b/i;

function findSectionHeader(
  line: string,
): { name: SectionName; trailingText: string } | null {
  const cleanedLine = line
    .trim()
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/^\d+[.)]\s*/, "")
    .trim();

  const separator = cleanedLine.indexOf(":");
  const heading =
    separator === -1 ? cleanedLine : cleanedLine.slice(0, separator).trim();
  const trailingText =
    separator === -1 ? "" : cleanedLine.slice(separator + 1).trim();
  const normalizedHeading = heading.replace(/\s*\(icd(?:[-\s]?10)?\)\s*$/i, "").trim();

  for (const section of sectionHeaders) {
    if (section.pattern.test(normalizedHeading)) {
      return { name: section.name, trailingText };
    }
  }

  return null;
}

function cleanEntry(line: string): string {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, "")
    .trim();
}

function isTableSeparator(line: string): boolean {
  return /^[\s|:-]+$/.test(line);
}

function isMedicationAbsenceStatement(text: string): boolean {
  const normalized = text.trim();
  return normalized.toLocaleLowerCase("de-DE") === "keine" ||
    medicationAbsencePattern.test(normalized);
}

function isMedicationTableHeader(line: string): boolean {
  const normalized = line.toLocaleLowerCase("de-DE");
  return (
    /\b(?:wirkstoff|medikament|arzneimittel|präparat)\b/.test(normalized) &&
    /\b(?:dosis|dosierung|stärke|einnahme|schema)\b/.test(normalized)
  );
}

function parseMedicationEntry(
  text: string,
  page: number,
): MedicationEntry {
  const cells = text
    .split("|")
    .map((cell) => cell.trim())
    .filter(Boolean);
  const detailText = cells.length > 1 ? cells.slice(1).join(" ") : text;
  const strengthMatch = detailText.match(/\b\d+(?:[.,]\d+)?\s*mg\b/i);
  const scheduleMatch = detailText.match(
    /\b(?:\d+\s*[-–]\s*\d+\s*[-–]\s*\d+(?:\s*[-–]\s*\d+)?|bei\s+bedarf)\b/i,
  );
  const substanceEnd = Math.min(
    ...[strengthMatch?.index, scheduleMatch?.index].filter(
      (index): index is number => index !== undefined,
    ),
    cells.length > 1 ? cells[0].length : text.length,
  );
  const substance =
    cells.length > 1
      ? cells[0]
      : text.slice(0, substanceEnd).replace(/[,:;\s-]+$/, "").trim();

  return {
    text,
    page,
    substance: substance || null,
    strengthMg: strengthMatch?.[0] ?? null,
    schedule: scheduleMatch?.[0] ?? null,
  };
}

export function extractDischargeLetter(
  pages: OcrPage[],
): DischargeExtraction {
  const diagnoses: EvidenceEntry[] = [];
  const allergies: EvidenceEntry[] = [];
  const medicationLines: EvidenceEntry[] = [];
  const emptyPages: number[] = [];
  const uncertainPages: number[] = [];
  let activeSection: SectionName | null = null;

  pages.forEach((page, index) => {
    const lines = page.markdown.split(/\r?\n/);
    if (ocrUncertaintyPattern.test(page.markdown)) {
      uncertainPages.push(index + 1);
    }
    if (!lines.some((line) => line.trim())) {
      emptyPages.push(index + 1);
    }

    for (const line of lines) {
      const heading = findSectionHeader(line);
      if (heading) {
        activeSection = heading.name;
        if (heading.trailingText) {
          const entry = cleanEntry(heading.trailingText);
          if (entry && !uncertaintyMarkerOnlyPattern.test(entry)) {
            const evidence = { text: entry, page: index + 1 };
            if (activeSection === "diagnoses") diagnoses.push(evidence);
            if (activeSection === "medications") {
              if (!isMedicationAbsenceStatement(entry)) {
                medicationLines.push(evidence);
              }
            }
            if (activeSection === "allergies") allergies.push(evidence);
          }
        }
        continue;
      }

      if (!activeSection || isTableSeparator(line)) continue;
      const entry = cleanEntry(line);
      if (!entry || uncertaintyMarkerOnlyPattern.test(entry)) continue;

      if (activeSection === "diagnoses") {
        diagnoses.push({ text: entry, page: index + 1 });
      } else if (activeSection === "medications") {
        if (
          !isMedicationTableHeader(entry) &&
          !isMedicationAbsenceStatement(entry)
        ) {
          medicationLines.push({ text: entry, page: index + 1 });
        }
      } else if (activeSection === "allergies") {
        allergies.push({ text: entry, page: index + 1 });
      }
    }
  });

  const flags = [
    "Review every extracted item against the original letter before use. OCR confidence scores are not available.",
  ];

  if (emptyPages.length > 0) {
    flags.push(
      `No readable OCR text was returned for page${emptyPages.length === 1 ? "" : "s"} ${emptyPages.join(", ")}. Check the scan.`,
    );
  }
  if (diagnoses.length === 0) {
    flags.push("No diagnosis entries were detected. Check the original letter.");
  }
  if (medicationLines.length === 0) {
    flags.push("No medication entries were detected. Check the original letter.");
  }
  if (allergies.length === 0) {
    flags.push(
      "No allergy information was detected. This does not mean the patient has no allergies; check the original letter.",
    );
  }
  if (uncertainPages.length > 0) {
    flags.push(
      `OCR marked text as unclear or unreadable on page${uncertainPages.length === 1 ? "" : "s"} ${uncertainPages.join(", ")}. Verify those details in the original.`,
    );
  }

  const medications = medicationLines.map(({ text, page }) =>
    parseMedicationEntry(text, page),
  );
  for (const medication of medications) {
    const missingDetails = [
      !medication.substance && "substance",
      !medication.strengthMg && "strength",
      !medication.schedule && "schedule",
    ].filter((detail): detail is string => Boolean(detail));
    if (missingDetails.length > 0) {
      flags.push(
        `Medication entry on page ${medication.page} has no detected ${missingDetails.join(", ")}. Check the original; do not infer missing details.`,
      );
    }
  }

  return {
    diagnoses,
    allergies,
    medications,
    flags,
    pageCount: pages.length,
  };
}
