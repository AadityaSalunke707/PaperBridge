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

function singleLine(text: string) {
  return text.trim().replace(/[\r\n]+/g, " ").replace(/\bGenannt:\s*/gi, "").replace(/\s+/g, " ");
}

function normalized(text: string) {
  return text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function withoutRepeatedSegments(text: string) {
  const seen = new Set<string>();
  return text.split(/\s*[,;|]\s*/).filter((part) => {
    const key = normalized(part);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(", ");
}

/** Remove only a repeated leading name; keep all other source wording intact. */
function additionalWording(name: string, original: string) {
  const wording = singleLine(original);
  if (!name || !wording.toLocaleLowerCase().startsWith(name.toLocaleLowerCase())) return wording;
  const remainder = wording.slice(name.length);
  if (remainder && !/^[\s,:;–—-]/.test(remainder)) return wording;
  return remainder.replace(/^[\s,:;–—-]+/, "").trim();
}

function uniqueParts(parts: string[]) {
  return parts.filter((part, index) => part && normalized(part) && !parts.slice(0, index).some(
    (previous) => ` ${normalized(previous)} `.includes(` ${normalized(part)} `),
  ));
}

/** Exactly the same bullet lines are displayed in the preview and sent to the clipboard. */
export function formatFinalText(draft: ReviewDraft): FinalText {
  const diagnosesText = draft.diagnoses.filter((item) =>
    item.included && (item.name.trim() || item.original?.text?.trim()),
  ).map((item) => {
    const name = singleLine(item.name || item.original?.text || "");
    const original = item.name.trim() ? withoutRepeatedSegments(additionalWording(name, item.original?.text ?? "")) : "";
    const status = singleLine(item.status === "other" ? item.statusText
      : item.status ? item.status.replace("-", " ") : item.statusText);
    const more = uniqueParts([
      original,
      status,
      singleLine(item.dateDiagnosed),
      singleLine(item.severity),
      singleLine(item.icdCode),
    ]).join(", ");
    return `• ${name}${more ? `: ${more}` : ""}`;
  }).join("\n");

  const medicationsText = draft.medications.filter((item) => item.included && (
    item.ingredient.trim() || item.product.trim() || item.dose.trim() ||
    item.route.trim() || item.form.trim() || item.frequency.trim() ||
    item.status.trim() || item.statusText.trim() || item.specialInstructions.trim() || item.sourceWording.trim()
  )).map((item) => {
    const ingredient = singleLine(item.ingredient);
    const product = singleLine(item.product);
    const [sourceMain = "", ...sourceDetails] = item.sourceWording.split(/\s*\|\s*/).map(singleLine);
    const name = ingredient || product || sourceMain;
    const extra = sourceMain && name !== sourceMain ? additionalWording(name, sourceMain) : "";
    const nameParts = uniqueParts([name, product !== name ? product : "", extra]);
    const fullName = nameParts.join(", ");
    const instructions = [
      item.dose, item.route, item.frequency,
      item.original?.schedule && item.original.schedule !== item.frequency ? item.original.schedule : "",
      item.specialInstructions, item.form,
      item.status === "other" ? item.statusText : item.status ? item.status.replace("-", " ") : item.statusText,
    ].map(singleLine).filter(Boolean);
    const additions = sourceDetails.filter((part) => ![fullName, ...instructions].some((value) => normalized(value) === normalized(part)));
    const details = uniqueParts([...instructions, ...additions]);
    return `• ${fullName}${details.length ? `: ${details.join("; ")}` : ""}`;
  }).join("\n");

  const combinedText = [
    diagnosesText && `Diagnoses\n${diagnosesText}`,
    medicationsText && `Medications\n${medicationsText}`,
  ].filter(Boolean).join("\n\n");
  return { diagnosesText, medicationsText, combinedText };
}
