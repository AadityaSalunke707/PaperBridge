export type PatientNameEvidence = {
  name: string;
  page: number;
};

export type PatientIdentityDocument = {
  documentId: string;
  documentName: string;
  status: "processed" | "failed" | "unknown";
  patientName: PatientNameEvidence | null;
};

export type PatientIdentityComparison = {
  status: "not-comparable" | "possible-mismatch" | "unverified" | "names-agree";
  note: string;
  documents: PatientIdentityDocument[];
};

const patientNameLabelPattern =
  /^(?:patient(?:in|\/in)?|patient(?:en|innen)?name|patient(?:'s)?\s+name|name\s+(?:des\s+patienten|der\s+patientin)|name\s+of\s+(?:the\s+)?patient)$/i;

const unreadableNamePattern =
  /\b(?:unreadable|unclear|uncertain|unleserlich|unklar|unsicher|nicht lesbar|nicht erkennbar)\b|�/i;

function stripMarkdown(value: string): string {
  return value
    .trim()
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`/g, "")
    .trim();
}

function isPatientNameLabel(value: string): boolean {
  const label = stripMarkdown(value)
    .replace(/[.:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  return patientNameLabelPattern.test(label);
}

function cleanPatientName(value: string): string | null {
  const name = stripMarkdown(value)
    .replace(/[|;]+$/, "")
    .replace(/\s+(?:geb(?:urtsdatum)?\.?|geboren am|date of birth)\b.*$/i, "")
    .replace(/[,;|]\s*(?:geb(?:urtsdatum)?\.?|geboren am|date of birth)\b.*$/i, "")
    .replace(/^(?:herr|herrn|frau|fr\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[,;:\s]+|[,;:\s]+$/g, "")
    .trim();

  if (
    !name ||
    !/\p{L}/u.test(name) ||
    unreadableNamePattern.test(name) ||
    /^(?:unknown|unbekannt|n\/?a|keine angabe|nicht angegeben)$/i.test(name)
  ) {
    return null;
  }

  return name;
}

function candidateFromLine(line: string): string | null {
  const cleanedLine = stripMarkdown(line);
  const documentSubject = cleanedLine.match(
    /\b(?:entlassungsbrief|entlassbrief)\s*[-–—:]\s*(?:frau|herrn?)\s+([^,;]+)/i,
  );
  if (documentSubject) return cleanPatientName(documentSubject[1]);

  const patientMention = cleanedLine.match(
    /\b(?:ihre[rn]?\s+)?patient(?:in|en)?\s+(?:frau|herrn?)\s+([^,;]+)/i,
  );
  if (patientMention) return cleanPatientName(patientMention[1]);

  const cells = line
    .split("|")
    .map(stripMarkdown)
    .filter(Boolean);

  if (cells.length > 1 && isPatientNameLabel(cells[0])) {
    return cleanPatientName(cells[1]);
  }

  const separator = cleanedLine.match(/^(.+?)\s*[:=]\s*(.+)$/);
  if (!separator || !isPatientNameLabel(separator[1])) return null;

  const value = separator[2].split("|")[0];
  return cleanPatientName(value);
}

function normalizePatientName(name: string): string {
  return name
    .normalize("NFKC")
    .toLocaleLowerCase("de-DE")
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .sort()
    .join(" ");
}

export function extractPatientName(rawPages: unknown): PatientNameEvidence | null {
  if (!Array.isArray(rawPages)) return null;

  const candidates: PatientNameEvidence[] = [];

  rawPages.forEach((page, index) => {
    if (
      typeof page !== "object" ||
      page === null ||
      !("markdown" in page) ||
      typeof page.markdown !== "string"
    ) {
      return;
    }

    for (const line of page.markdown.split(/\r?\n/)) {
      const name = candidateFromLine(line);
      if (name) candidates.push({ name, page: index + 1 });
    }
  });

  const uniqueNames = new Set(
    candidates.map(({ name }) => normalizePatientName(name)),
  );
  if (uniqueNames.size !== 1) return null;

  return candidates[0] ?? null;
}

export function comparePatientNames(
  documents: PatientIdentityDocument[],
): PatientIdentityComparison {
  if (documents.length < 2) {
    return {
      status: "not-comparable",
      note: "At least two documents are needed for a patient-name comparison. Identity is not confirmed.",
      documents,
    };
  }

  const identifiedDocuments = documents.filter(
    (document) => document.patientName !== null,
  );
  const uniqueNames = new Set(
    identifiedDocuments.map((document) =>
      normalizePatientName(document.patientName!.name),
    ),
  );

  if (uniqueNames.size > 1) {
    return {
      status: "possible-mismatch",
      note: "Possible patient mismatch: different patient names were read from the documents. Verify each original before using these results.",
      documents,
    };
  }

  if (identifiedDocuments.length !== documents.length) {
    return {
      status: "unverified",
      note: "The patient name could not be read unambiguously from every document. Patient identity is unverified; review each original.",
      documents,
    };
  }

  return {
    status: "names-agree",
    note: "The extracted patient names agree. A name match alone does not confirm identity; check the original documents.",
    documents,
  };
}

export type PatientGroup = {
  /** Normalized name; stable key for "only this patient". */
  key: string;
  /** Name as read from the first document of this group. */
  name: string;
  documentIds: string[];
};

export type PatientScopeAnalysis = {
  /** Patients with a readable name, most documents first (ties keep upload order). */
  groups: PatientGroup[];
  /** Key and name of the patient with strictly the most documents; null on a tie. */
  mainKey: string | null;
  mainName: string | null;
  /** True when more than one patient name was read: the doctor must choose. */
  needsChoice: boolean;
  /** Documents to mark red: named documents of anyone but the main patient. */
  flaggedDocumentIds: string[];
  /** Documents with no readable name. Never treated as another patient. */
  unreadDocumentIds: string[];
};

/**
 * Most scans are for one patient, so a document with a different name is
 * probably a wrong page. Groups documents by patient name; the patient with
 * the most documents is the main one. Matching names do not verify identity.
 */
export function analyzePatientScope(
  documents: PatientIdentityDocument[],
): PatientScopeAnalysis {
  const byKey = new Map<string, PatientGroup>();
  const unreadDocumentIds: string[] = [];

  for (const document of documents) {
    if (!document.patientName) {
      unreadDocumentIds.push(document.documentId);
      continue;
    }
    const key = normalizePatientName(document.patientName.name);
    const group = byKey.get(key);
    if (group) group.documentIds.push(document.documentId);
    else byKey.set(key, { key, name: document.patientName.name, documentIds: [document.documentId] });
  }

  const groups = [...byKey.values()].sort(
    (a, b) => b.documentIds.length - a.documentIds.length,
  );
  const needsChoice = groups.length > 1;
  const hasMain = groups.length === 1 || (needsChoice && groups[0].documentIds.length > groups[1].documentIds.length);
  const main = hasMain ? groups[0] : null;

  return {
    groups,
    mainKey: main?.key ?? null,
    mainName: main?.name ?? null,
    needsChoice,
    flaggedDocumentIds: needsChoice
      ? groups.filter((group) => group !== main).flatMap((group) => group.documentIds)
      : [],
    unreadDocumentIds,
  };
}

/** Ids of named documents that belong to a patient other than `key`. */
export function documentsOutsidePatient(
  scope: PatientScopeAnalysis,
  key: string,
): string[] {
  if (!scope.groups.some((group) => group.key === key)) return [];
  return scope.groups
    .filter((group) => group.key !== key)
    .flatMap((group) => group.documentIds);
}
