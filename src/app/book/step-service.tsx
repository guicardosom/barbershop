"use client";

import { formatPrice } from "@/booking/display";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { StepFrame, type FrameProps } from "./frame";
import type { ServiceOption } from "./types";

type Props = {
  frame: Omit<FrameProps, "step" | "heading" | "children" | "asideAction" | "onBack" | "bar">;
  services: ServiceOption[];
  serviceId: string | null;
  onSelect: (id: string) => void;
  onContinue: () => void;
};

export function StepService({ frame, services, serviceId, onSelect, onContinue }: Props) {
  const button = (
    <Button disabled={!serviceId} onClick={onContinue}>
      Continue
    </Button>
  );

  return (
    <StepFrame {...frame} step={1} heading="Choose a service" asideAction={button} aside={false}>
      <p className="-mt-2 text-muted">You pay in the shop.</p>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Service</legend>
        {services.map((service) => (
          <RadioCard
            key={service.id}
            name="service"
            value={service.id}
            checked={service.id === serviceId}
            onChange={() => onSelect(service.id)}
          >
            <span className="flex items-center justify-between gap-3">
              <span>
                <span className="block font-semibold">{service.name}</span>
                <span className="block text-muted">{service.durationMinutes} min</span>
              </span>
              <span className="text-lg font-semibold">{formatPrice(service.priceCents)}</span>
            </span>
          </RadioCard>
        ))}
      </fieldset>
      <div className="mt-auto pt-2">{button}</div>
    </StepFrame>
  );
}
