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
    <dl>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
          <div className="min-w-0">
            <dt className="text-sm leading-5 text-muted">{row.label}</dt>
            <dd className="font-semibold">{row.value}</dd>
          </div>
          <Button
            variant="text"
            className="shrink-0"
            aria-label={`Change ${row.label.toLowerCase()}`}
            onClick={() => onChange(row.key)}
          >
            Change
          </Button>
        </div>
      ))}
    </dl>
  );
}

export type FrameProps = {
  step: number;
  heading: string;
  /** Moves focus to the heading when the step appears, so screen readers start there. */
  focusHeading: boolean;
  onBack?: () => void;
  /** An alert shown above the heading. */
  notice?: ReactNode;
  /** The "chosen so far" line under the progress on small screens. */
  bar?: ReactNode;
  rows: SummaryRow[];
  onChangeRow: (key: SummaryKey) => void;
  /** The main button, shown in the summary card from lg. Small screens render it in `children`. */
  asideAction?: ReactNode;
  /** Whether the summary card shows beside the step from lg. */
  aside?: boolean;
  children: ReactNode;
};

export function StepFrame({
  step,
  heading,
  focusHeading,
  onBack,
  notice,
  bar,
  rows,
  onChangeRow,
  asideAction,
  aside = true,
  children,
}: FrameProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
    // Only when the step first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6 lg:max-w-5xl lg:px-8">
      <Progress step={step} labels={STEP_LABELS} />

      <div className={`mt-4 grid flex-1 gap-6 lg:mt-6 ${aside ? "lg:grid-cols-[minmax(0,1fr)_342px] lg:gap-8" : ""}`}>
        <div className={`flex min-w-0 flex-col gap-4 ${aside ? "" : "lg:max-w-xl"}`}>
          {onBack ? (
            <div>
              <Button variant="text" onClick={onBack} className="-ml-1">
                <ChevronLeftIcon className="size-5" />
                Back
              </Button>
            </div>
          ) : null}
          {notice}
          {bar ? <div className="lg:hidden">{bar}</div> : null}
          <h1 ref={headingRef} tabIndex={-1} className="outline-none">
            {heading}
          </h1>
          {children}
        </div>

        {aside ? (
          <aside aria-label="Your booking" className="hidden self-start lg:block">
            <div className="rounded-card border border-line bg-surface p-6">
              <h2>Your booking</h2>
              <div className="mt-3">
                <SummaryList rows={rows} onChange={onChangeRow} />
              </div>
              <p className="mt-3 text-muted">You pay in the shop.</p>
              {asideAction ? <div className="mt-4">{asideAction}</div> : null}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** The "Haircut · 30 min · $35   Change" line under the progress on small screens. */
export function SummaryBar({
  lead,
  rest,
  onChange,
}: {
  /** In bold, for example the service name. */
  lead: string;
  rest?: string;
  onChange?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-card bg-sand px-4 py-2">
      <p className="min-w-0">
        <span className="font-semibold">{lead}</span>
        {rest ? ` · ${rest}` : null}
      </p>
      {onChange ? (
        <Button variant="text" className="shrink-0" onClick={onChange}>
          Change
        </Button>
      ) : null}
    </div>
  );
}
