"use client";

import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { StepFrame, SummaryBar, type FrameProps } from "./frame";
import type { BarberOption, ServiceOption } from "./types";

type Props = {
  frame: Omit<FrameProps, "step" | "heading" | "children" | "asideAction" | "bar" | "onBack"> & {
    onBack: () => void;
  };
  service: ServiceOption;
  barbers: BarberOption[];
  /** A barber's id, or "any". */
  barberId: string;
  onSelect: (id: string) => void;
  onContinue: () => void;
  onChangeService: () => void;
  priceText: string;
};

const initials = (name: string) => name.trim().slice(0, 1).toUpperCase();

export function StepBarber({
  frame,
  service,
  barbers,
  barberId,
  onSelect,
  onContinue,
  onChangeService,
  priceText,
}: Props) {
  const button = <Button onClick={onContinue}>Continue</Button>;

  return (
    <StepFrame
      {...frame}
      step={2}
      heading="Choose a barber"
      asideAction={button}
      bar={
        <SummaryBar
          lead={service.name}
          rest={`${service.durationMinutes} min · ${priceText}`}
          onChange={onChangeService}
        />
      }
    >
      <p className="-mt-2 text-muted">Only barbers who offer this service are shown.</p>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Barber</legend>
        <RadioCard
          name="barber"
          value="any"
          checked={barberId === "any"}
          onChange={() => onSelect("any")}
        >
          <span className="flex items-center gap-3">
            <Avatar text="AB" />
            <span>
              <span className="block font-semibold">Any barber</span>
              <span className="block text-muted">We pick whoever is free at your time</span>
            </span>
          </span>
        </RadioCard>
        {barbers.map((barber) => (
          <RadioCard
            key={barber.id}
            name="barber"
            value={barber.id}
            checked={barberId === barber.id}
            onChange={() => onSelect(barber.id)}
          >
            <span className="flex items-center gap-3">
              <Avatar text={initials(barber.name)} />
              <span className="font-semibold">{barber.name}</span>
            </span>
          </RadioCard>
        ))}
      </fieldset>
      <div className="mt-auto pt-2 lg:hidden">{button}</div>
    </StepFrame>
  );
}

// No photos in version 1: initials in a rounded square.
function Avatar({ text }: { text: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-12 shrink-0 place-items-center rounded-card border-2 border-line-strong bg-surface font-semibold text-pine"
    >
      {text}
    </span>
  );
}
