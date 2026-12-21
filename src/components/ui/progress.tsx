import { CheckIcon } from "./icons";

// "Step 3 of 4 · Date and time" is the text screen readers get. Below lg a bar
// shows it, from lg a labelled stepper does; both are decoration (aria-hidden).
type ProgressProps = {
  step: number;
  labels: readonly string[];
};

export function Progress({ step, labels }: ProgressProps) {
  const total = labels.length;
  return (
    <div>
      <p className="text-base font-semibold text-muted">
        Step {step} of {total} · {labels[step - 1]}
      </p>

      <div aria-hidden="true" className="mt-2 flex gap-2 lg:hidden">
        {labels.map((label, i) => (
          <span
            key={label}
            className={`h-2 flex-1 rounded-full border-2 border-pine ${i < step ? "bg-pine" : "bg-transparent"}`}
          />
        ))}
      </div>

      <ol aria-hidden="true" className="mt-3 hidden grid-cols-4 gap-6 lg:grid">
        {labels.map((label, i) => {
          const done = i + 1 < step;
          const current = i + 1 === step;
          return (
            <li key={label} className={`border-b-4 pb-3 ${i < step ? "border-pine" : "border-line-strong"}`}>
              <span className="flex items-center gap-3 text-lg font-semibold">
                {done ? (
                  <CheckIcon className="size-6 text-pine" />
                ) : (
                  <span
                    className={`grid size-8 place-items-center rounded-full border-2 text-base ${
                      current ? "border-pine bg-pine text-white" : "border-line-strong text-muted"
                    }`}
                  >
                    {i + 1}
                  </span>
                )}
                <span className={current || done ? "text-pine" : "text-muted"}>{label}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
