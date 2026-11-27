"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FieldEdit, VerifiedField } from "@/types/extraction";

/**
 * One editable field. Red = a human must decide (unsure or empty).
 * Colour is never the only signal: icon + text state + reason are shown.
 */
export function ReviewField({
  field,
  edit,
  showDocument,
  onType,
  onConfirm,
  onReset,
}: {
  field: VerifiedField;
  edit: FieldEdit | undefined;
  showDocument: boolean;
  onType: (value: string) => void;
  onConfirm: () => void;
  onReset: () => void;
}) {
  const open = field.status !== "ok" && !edit?.resolved;
  const resolved = field.status !== "ok" && Boolean(edit?.resolved);
  const value = edit?.value ?? field.value;
  const inputId = `field-${field.id}`;
  const noteId = `note-${field.id}`;
  const isEmpty = field.status === "empty";

  return (
    <div
      data-state={open ? "open" : resolved ? "resolved" : "ok"}
      className={cn(
        "rounded-xl border p-3",
        open
          ? "border-danger-text bg-danger-background"
          : "border-border bg-surface",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-text-primary"
        >
          {field.label}
        </label>
        {open && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger-text">
            <TriangleAlert aria-hidden className="size-3.5" />
            {isEmpty ? "Missing" : "Needs review"}
          </span>
        )}
        {resolved && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-text">
            <CircleCheck aria-hidden className="size-3.5" />
            Checked by you
          </span>
        )}
      </div>

      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(e) => onType(e.target.value)}
        aria-invalid={open || undefined}
        aria-describedby={open ? noteId : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={500}
        placeholder={isEmpty ? "Enter value" : undefined}
        className={cn(
          "mt-1.5 min-h-11 w-full rounded-lg border bg-surface px-3 text-base text-text-primary outline-none",
          "focus-visible:ring-3 focus-visible:ring-ring/50",
          open ? "border-danger-text" : "border-border-strong",
        )}
      />

      {open && (
        <div id={noteId} className="mt-2 text-sm text-danger-text">
          {field.reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      )}

      {(field.source || showDocument) && (
        <p className="mt-2 break-words text-xs text-text-muted">
          {showDocument && field.document ? `${field.document}` : ""}
          {showDocument && field.document && field.page ? ", " : ""}
          {field.page ? `page ${field.page}` : ""}
          {field.source && field.source !== field.value
            ? ` · Original: “${field.source}”`
            : ""}
        </p>
      )}

      {(open || resolved) && (
        <div className="mt-3 flex gap-2">
          {open ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-xl"
              onClick={onConfirm}
            >
              {isEmpty ? "Nothing to add" : "Looks correct"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 rounded-xl"
              onClick={onReset}
            >
              Undo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
