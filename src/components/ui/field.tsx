import { useId, type ComponentProps } from "react";
import { ErrorIcon } from "./icons";

type FieldProps = Omit<ComponentProps<"input">, "id"> & {
  label: string;
  /** Shown after the label, for example "(optional)". */
  labelNote?: string;
  /** Help text under the label. */
  hint?: string;
  /** Error text. Also sets aria-invalid and links the text to the input. */
  error?: string;
  /** Lets a form summary link to the input. Defaults to a generated id. */
  id?: string;
};

export function Field({ label, labelNote, hint, error, id, className, ...input }: FieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div>
      <label htmlFor={inputId} className="block font-semibold leading-[22px]">
        {label}
        {labelNote ? <span className="font-normal text-muted"> {labelNote}</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="mt-1 text-sm leading-5 text-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`mt-2 block min-h-12 w-full rounded-control border-2 bg-surface px-3 text-base ${
          error ? "border-danger" : "border-line-strong"
        } ${className ?? ""}`}
        {...input}
      />
      {error ? (
        <p id={errorId} className="mt-2 flex gap-2 text-sm leading-5 font-semibold text-danger">
          <ErrorIcon className="size-5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
