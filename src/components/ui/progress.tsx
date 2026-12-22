// "Step 3 of 4 · Date and time" is the text screen readers get. The bar is
// decoration (aria-hidden), on every screen width.
type ProgressProps = {
  step: number;
  labels: readonly string[];
};

export function Progress({ step, labels }: ProgressProps) {
  return (
    <div>
      <p className="text-base font-semibold text-muted">
        Step {step} of {labels.length} · {labels[step - 1]}
      </p>
      <div aria-hidden="true" className="mt-2 flex gap-2">
        {labels.map((label, i) => (
          <span
            key={label}
            className={`h-2 flex-1 rounded-full border-2 border-pine ${i < step ? "bg-pine" : "bg-transparent"}`}
          />
        ))}
      </div>
    </div>
  );
}
