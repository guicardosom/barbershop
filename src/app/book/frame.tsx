"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Progress } from "@/components/ui/progress";
import { STEP_LABELS, type SummaryKey, type SummaryRow } from "./types";

/** Label, value and a Change button for each choice made so far. */
export function SummaryList({
  rows,
  onChange,
}: {
  rows: SummaryRow[];
  onChange: (key: SummaryKey) => void;
}) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.key} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
          <div className="min-w-0">
            <p className="text-sm leading-5 text-muted">{row.label}</p>
            <p className="font-semibold">{row.value}</p>
          </div>
          <Button
            variant="text"
            className="shrink-0"
            aria-label={`Change ${row.label.toLowerCase()}`}
            onClick={() => onChange(row.key)}
          >
            Change
          </Button>
        </li>
      ))}
    </ul>
  );
}

export type FrameProps = {
  step: number;
  /** The names of the steps, if not the booking flow's. */
  labels?: readonly string[];
  heading: string;
  /** Moves focus to the heading when the step appears, so screen readers start there. */
  focusHeading: boolean;
  onBack?: () => void;
  /** An alert shown above the heading. */
  notice?: ReactNode;
  /** The "chosen so far" line under the progress on steps 2 and 3. */
  bar?: ReactNode;
  /** The full summary, used on step 4. */
  rows: SummaryRow[];
  onChangeRow: (key: SummaryKey) => void;
  children: ReactNode;
};

// From 768 px (md) the same layout sits in a centred white card, 640 px wide.
export function StepFrame({
  step,
  labels = STEP_LABELS,
  heading,
  focusHeading,
  onBack,
  notice,
  bar,
  children,
}: FrameProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
    // Only when the step first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6 md:my-10 md:max-w-160 md:flex-none md:rounded-3xl md:border md:border-line md:bg-surface md:p-10">
      <Progress step={step} labels={labels} />
      <div className="mt-4 flex flex-1 flex-col gap-4">
        {onBack ? (
          <div>
            <Button variant="text" onClick={onBack} className="-ml-1">
              <ChevronLeftIcon className="size-5" />
              Back
            </Button>
          </div>
        ) : null}
        {notice}
        {bar}
        <h1 ref={headingRef} tabIndex={-1} className="outline-none">
          {heading}
        </h1>
        {children}
      </div>
    </div>
  );
}

/** The "Haircut · 30 min · $35   Change" line under the progress on small screens. */
export function SummaryBar({
  lead,
  rest,
  price,
  onChange,
}: {
  /** In bold, for example the service name. */
  lead: string;
  rest?: string;
  /** Shown from md up only, like the design. */
  price?: string;
  onChange?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-card bg-sand px-4 py-2">
      <p className="min-w-0">
        <span className="font-semibold">{lead}</span>
        {rest ? ` · ${rest}` : null}
        {price ? <span className="hidden md:inline"> · {price}</span> : null}
      </p>
      {onChange ? (
        <Button variant="text" className="shrink-0" onClick={onChange}>
          Change
        </Button>
      ) : null}
    </div>
  );
}
