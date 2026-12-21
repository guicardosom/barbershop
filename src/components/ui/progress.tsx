// "Step 3 of 4 · Date and time", plus a bar. The text is what screen readers
// read; the bar is decoration and hidden from them.
type ProgressProps = {
  step: number;
  total: number;
  label: string;
};

export function Progress({ step, total, label }: ProgressProps) {
  return (
    <div>
      <p className="text-base font-semibold text-muted">
        Step {step} of {total} · {label}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-2">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-2 flex-1 rounded-full border-2 border-pine ${i < step ? "bg-pine" : "bg-transparent"}`}
          />
        ))}
      </div>
    </div>
  );
}
