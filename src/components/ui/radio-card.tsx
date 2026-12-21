import type { ComponentProps, ReactNode } from "react";
import { CheckIcon } from "./icons";

type RadioCardProps = Omit<ComponentProps<"input">, "type" | "children"> & {
  children: ReactNode;
  /** "dot" for choices, "check" for the time rows. Both show selection without colour. */
  indicator?: "dot" | "check";
};

// A native radio input, so the arrow keys and screen readers work as usual.
// The input is hidden but focusable; the card shows its focus and checked state.
export function RadioCard({ children, indicator = "dot", className, ...input }: RadioCardProps) {
  return (
    <label
      className={`group flex min-h-[52px] cursor-pointer items-center gap-3 rounded-card border-2 border-line-strong bg-surface p-4 has-checked:border-pine has-checked:bg-pine-soft has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pine has-disabled:cursor-not-allowed has-disabled:opacity-60 ${className ?? ""}`}
    >
      <input type="radio" className="peer sr-only" {...input} />
      {indicator === "dot" ? (
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-line-strong bg-surface group-has-checked:border-pine"
        >
          <span className="size-3 rounded-full bg-pine opacity-0 group-has-checked:opacity-100" />
        </span>
      ) : (
        <CheckIcon className="size-6 shrink-0 text-pine opacity-0 group-has-checked:opacity-100 md:hidden" />
      )}
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
