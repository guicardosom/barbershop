"use client";

import { useState, type FormEvent } from "react";
import { formatPrice } from "@/booking/display";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useFocusInvalid, useFocusOn } from "../client-parts";
import { createServiceAction, updateServiceAction } from "../owner-actions";
import { Done, useSend } from "../owner-client-parts";
import { Note, SaveFailed } from "../owner-parts";
import { Actions, BackLink, Screen, Title } from "../staff-parts";
import { parseMinutesText, parsePriceText } from "./service-text";

type Values = { name: string; durationMinutes: number; priceCents: number };
type Errors = { name?: string; length?: string; price?: string };

/** Adds a service, or edits the one given. */
export function ServiceForm({ service }: { service?: Values & { id: string } }) {
  const { ready, sending, send } = useSend();
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState<{ lost: boolean } | null>(null);
  const [saved, setSaved] = useState<Values | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(failed);
  const form = useFocusInvalid(errors);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const durationMinutes = parseMinutesText(String(data.get("length")));
    const priceCents = parsePriceText(String(data.get("price")));
    const found: Errors = {
      name: !name ? "Enter a name." : name.length > 60 ? "Use 60 characters or fewer." : undefined,
      length: durationMinutes === null ? "Enter a length from 5 to 240 minutes." : undefined,
      price: priceCents === null ? "Enter a price up to $1,000." : undefined,
    };
    setErrors(found);
    setFailed(null);
    if (found.name || durationMinutes === null || priceCents === null) return;
    const values = { name, durationMinutes, priceCents };
    const result = await send(() =>
      service ? updateServiceAction({ serviceId: service.id, ...values }) : createServiceAction(values),
    );
    if (result.ok) setSaved(values);
    else if (result.reason === "duplicate_name") {
      setErrors({ name: "That name is already used. Pick another." });
    } else setFailed({ lost: result.reason === "lost" });
  }

  if (saved && service) {
    return (
      <Done title="Changes saved">
        <p>
          {saved.name} is now {saved.durationMinutes} min · {formatPrice(saved.priceCents)}. Existing bookings
          keep their old price and length.
        </p>
        <a href="/staff/services" className={buttonClass("primary")}>
          Back to services
        </a>
      </Done>
    );
  }
  if (saved) {
    return (
      <Done title="Service added">
        <p>{saved.name} is at the end of the list.</p>
        <Note>It can&apos;t be booked until at least one barber does it. Tick it on each barber&apos;s page.</Note>
        <Actions>
          <a href="/staff/services" className={buttonClass("primary")}>
            Back to services
          </a>
          <a href="/staff/services/new" className={buttonClass("secondary")}>
            Add another service
          </a>
        </Actions>
      </Done>
    );
  }

  return (
    <Screen>
      <BackLink href="/staff/services">Services</BackLink>
      <Title eyebrow="Owner" intro={service ? undefined : "It goes last in the booking list."}>
        {service ? `Edit ${service.name}` : "Add service"}
      </Title>
      {service ? <Note>Existing bookings keep their old price and length.</Note> : null}
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {failed ? <SaveFailed what={service ? "save your changes" : "add the service"} lost={failed.lost} /> : null}
      </div>
      <form ref={form} method="post" noValidate onSubmit={submit}>
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
          <Field
            name="name"
            label="Name"
            hint="Up to 60 characters."
            defaultValue={service?.name}
            autoComplete="off"
            error={errors.name}
          />
          <Field
            name="length"
            label="Length in minutes"
            hint="From 5 to 240."
            inputMode="numeric"
            defaultValue={service?.durationMinutes}
            autoComplete="off"
            error={errors.length}
          />
          <Field
            name="price"
            label="Price in dollars"
            hint="Up to $1,000. For example, 35 or 35.50."
            inputMode="decimal"
            defaultValue={service ? formatPrice(service.priceCents).slice(1) : undefined}
            autoComplete="off"
            error={errors.price}
          />
          <Actions>
            <Button type="submit" disabled={!ready || sending}>
              {service
                ? sending
                  ? "Saving changes…"
                  : "Save changes"
                : sending
                  ? "Adding service…"
                  : "Add service"}
            </Button>
            <a href="/staff/services" className={buttonClass("secondary")}>
              Cancel
            </a>
          </Actions>
        </fieldset>
      </form>
    </Screen>
  );
}
