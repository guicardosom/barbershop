"use client";

import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import type { FieldErrors } from "@/booking/submit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { InfoIcon, SpinnerIcon } from "@/components/ui/icons";
import { RETENTION_DAYS } from "@/lib/shop";
import { StepFrame, SummaryList, type FrameProps } from "./frame";
import type { Details } from "./types";

type Props = {
  frame: Omit<FrameProps, "step" | "heading" | "children" | "asideAction" | "bar" | "onBack" | "notice" | "aside"> & {
    onBack: () => void;
  };
  details: Details;
  onEdit: (field: keyof Details, value: string) => void;
  fieldErrors: FieldErrors;
  /** An alert for the whole form (a failed booking, the bot check, too many attempts). */
  formAlert?: ReactNode;
  /** Goes up each time the alert or the error summary should be read out and focused. */
  focusSignal: number;
  submitting: boolean;
  /** Cloudflare's widget, with its reserved space. */
  botSlot: ReactNode;
  onSubmit: () => void;
};

const FIELD_IDS = { name: "field-name", email: "field-email", phone: "field-phone" } as const;

export function StepDetails({
  frame,
  details,
  onEdit,
  fieldErrors,
  formAlert,
  focusSignal,
  submitting,
  botSlot,
  onSubmit,
}: Props) {
  const alertBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusSignal > 0) alertBox.current?.focus();
  }, [focusSignal]);

  const failing = (["name", "email", "phone"] as const).filter((field) => fieldErrors[field]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  const notice =
    failing.length > 0 || formAlert ? (
      <div ref={alertBox} tabIndex={-1} className="outline-none">
        {failing.length > 0 ? (
          <Alert
            tone="danger"
            role="alert"
            title={`Fix ${failing.length} ${failing.length === 1 ? "thing" : "things"} to continue`}
          >
            <ul className="list-disc pl-5">
              {failing.map((field) => (
                <li key={field}>
                  <a
                    href={`#${FIELD_IDS[field]}`}
                    className="font-semibold text-danger underline underline-offset-4"
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(FIELD_IDS[field])?.focus();
                    }}
                  >
                    {fieldErrors[field]}
                  </a>
                </li>
              ))}
            </ul>
          </Alert>
        ) : (
          formAlert
        )}
      </div>
    ) : null;

  return (
    <StepFrame {...frame} step={4} heading="Your details" notice={notice} onBack={frame.onBack}>
      <div className="rounded-card border border-line bg-surface px-4 md:bg-cream">
        <SummaryList rows={frame.rows} onChange={frame.onChangeRow} />
      </div>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        <Field
          id={FIELD_IDS.name}
          name="name"
          label="Full name"
          autoComplete="name"
          value={details.name}
          error={fieldErrors.name}
          onChange={(event) => onEdit("name", event.target.value)}
        />
        <Field
          id={FIELD_IDS.email}
          name="email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={details.email}
          error={fieldErrors.email}
          onChange={(event) => onEdit("email", event.target.value)}
        />
        <Field
          id={FIELD_IDS.phone}
          name="phone"
          label="Phone"
          labelNote="(optional)"
          hint="Only used if the shop needs to reach you about this booking."
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={details.phone}
          error={fieldErrors.phone}
          onChange={(event) => onEdit("phone", event.target.value)}
        />

        <div className="flex gap-3 rounded-card bg-sand p-4">
          <InfoIcon className="mt-0.5 size-6 shrink-0 text-pine" />
          <p>
            <strong>Your details are used only for this booking.</strong> We delete them {RETENTION_DAYS} days after your
            visit.
          </p>
        </div>

        <div className="flex gap-3 rounded-card bg-sand p-4">
          <InfoIcon className="mt-0.5 size-6 shrink-0 text-pine" />
          <p>
            <strong>You pay in the shop.</strong> Nothing to pay now.
          </p>
        </div>

        {botSlot}

        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <SpinnerIcon className="size-6" />
              Booking…
            </>
          ) : (
            "Book appointment"
          )}
        </Button>
        <p role="status" className="sr-only">
          {submitting ? "Booking your appointment" : ""}
        </p>
      </form>
    </StepFrame>
  );
}
