import type { ReviewDraft } from "@/lib/review-draft";

export type FinalText = {
  diagnosesText: string;
  medicationsText: string;
  combinedText: string;
};

export type ApprovalSnapshot = Readonly<FinalText & {
  revision: number;
  approvedAt: string;
}>;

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
  ].join("\n")).join("\n\n");

  const medicationsText = draft.medications.filter((item) => item.included && (
    item.ingredient.trim() || item.product.trim() || item.dose.trim() ||
    item.route.trim() || item.form.trim() || item.frequency.trim() ||
    item.statusText.trim() || item.specialInstructions.trim()
  )).map((item) => [
    ...details([
      ["Active ingredient", item.ingredient],
      ["Product", item.product],
      ["Dose per administration", item.dose],
      ["Route / how taken", item.route],
      ["Form", item.form],
      ["Frequency & timing", item.frequency],
      ["Status", item.status === "other" ? item.statusText : item.status ? item.status.replace("-", " ") : item.statusText],
      ["Special instructions", item.specialInstructions],
    ]),
  ].join("\n")).join("\n\n");

  const combinedText = [
    diagnosesText && `Diagnoses\n${diagnosesText}`,
    medicationsText && `Medications\n${medicationsText}`,
  ].filter(Boolean).join("\n\n");
  return { diagnosesText, medicationsText, combinedText };
}
