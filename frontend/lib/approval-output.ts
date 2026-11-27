import type { ReviewDraft, SourceReference } from "@/lib/review-draft";

export type FinalText = {
  diagnosesText: string;
  medicationsText: string;
  combinedText: string;
};

export type ApprovalSnapshot = Readonly<FinalText & {
  revision: number;
  approvedAt: string;
}>;

function sourceText(source: SourceReference, manual: boolean) {
  const parts = [source.documentName, source.documentDate, source.page ? `page ${source.page}` : ""].filter(Boolean);
  return `Source: ${parts.join(" · ") || (manual ? "Manual entry" : "Not identified")}`;
}

function details(fields: [string, string][]) {
  return fields.filter(([, text]) => text.trim()).map(([label, text]) => `${label}: ${text.trim()}`);
}

/** Only reviewed, included fields; no inferred values or clinical rewriting. */
export function formatFinalText(draft: ReviewDraft): FinalText {
  const diagnosesText = draft.diagnoses.filter((item) => item.included && item.name.trim()).map((item) => [
    item.name.trim(),
    ...details([
      ["Date diagnosed", item.dateDiagnosed],
      ["Status", item.status === "other" ? item.statusText : item.status ? item.status.replace("-", " ") : item.statusText],
      ["Severity", item.severity],
      ["ICD code", item.icdCode],
    ]),
    sourceText(item.source, item.origin === "manual"),
  ].join("\n")).join("\n\n");

  const medicationsText = draft.medications.filter((item) => item.included && (item.ingredient.trim() || item.product.trim() || item.sourceWording.trim())).map((item) => [
    ...details([
      ["Active ingredient", item.ingredient],
      ["Product", item.product],
      ["Strength", item.strength],
      ["Dose per administration", item.dose],
      ["Route / how taken", item.route],
      ["Form", item.form],
      ["Frequency & timing", item.frequency],
      ["Status", item.status === "other" ? item.statusText : item.status ? item.status.replace("-", " ") : item.statusText],
      ["Special instructions", item.specialInstructions],
      // The extracted wording contains details that cannot reliably be assigned
      // to dose or strength. Keep it verbatim rather than guessing.
      ["Original wording", item.sourceWording],
      ["Unclassified mg match", item.extractedMgMatch],
    ]),
    sourceText(item.source, item.origin === "manual"),
  ].join("\n")).join("\n\n");

  const combinedText = [
    diagnosesText && `Diagnoses\n${diagnosesText}`,
    medicationsText && `Medications\n${medicationsText}`,
  ].filter(Boolean).join("\n\n");
  return { diagnosesText, medicationsText, combinedText };
}
