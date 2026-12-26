"use client";

import { useState, type FormEvent } from "react";
import { formatPrice } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn } from "../../../client-parts";
import { setBarberServicesAction } from "../../../owner-actions";
import { Note, SaveFailed } from "../../../owner-parts";
import { Actions, BackLink, Screen, Title } from "../../../staff-parts";
import { ChangeSaved, ConfirmChange } from "../../change-screens";
import { useBarberChange } from "../../use-barber-change";

type Service = { id: string; name: string; durationMinutes: number; priceCents: number };

export function ServicesForm({
  barberId,
  name,
  services,
  does,
}: {
  barberId: string;
  name: string;
  services: Service[];
  does: string[];
}) {
  const [ticked, setTicked] = useState(does);
  const change = useBarberChange((seen) => setBarberServicesAction({ barberId, serviceIds: ticked, seen }));
  const alertBox = useFocusOn<HTMLDivElement>(change.failed);
  const back = `/staff/barbers/${barberId}`;

  if (change.saved) return <ChangeSaved what={`${name}'s services are saved.`} affected={change.saved} />;

  if (change.affected) {
    const removed = services.filter((s) => does.includes(s.id) && !ticked.includes(s.id));
    const one = removed.length === 1 ? removed[0] : null;
    return (
      <ConfirmChange
        barberName={name}
        title={one ? `Remove ${one.name} from ${name}?` : `Change ${name}'s services?`}
        intro={`${name} stops doing ${one ? "this service" : "these services"}.`}
        affected={change.affected}
        changed={change.changed}
        failed={change.failed}
        ready={change.ready}
        sending={change.sending}
        onSave={change.save}
        onBack={change.reset}
      />
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void change.save();
  }

  return (
    <Screen>
      <BackLink href={back}>{name}</BackLink>
      <Title eyebrow="Owner" intro="Tick each service they do.">
        Services for {name}
      </Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {change.failed ? <SaveFailed what="save the services" lost={change.failed.lost} /> : null}
      </div>
      {ticked.length === 0 ? (
        <Alert tone="warning" title="No services ticked">
          {name} can&apos;t be booked until at least one service is ticked.
        </Alert>
      ) : (
        <Note>Only active services are listed.</Note>
      )}
      <form method="post" noValidate onSubmit={submit}>
        <fieldset disabled={change.sending} className="flex min-w-0 flex-col gap-5">
          <fieldset>
            <legend className="font-semibold">Services {name} does</legend>
            <div className="mt-2 flex flex-col gap-2">
              {services.map((service) => (
                <label
                  key={service.id}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border-2 border-line-strong bg-surface p-3 has-checked:border-pine has-checked:bg-pine-soft"
                >
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-pine"
                    checked={ticked.includes(service.id)}
                    onChange={(event) =>
                      setTicked((now) =>
                        event.target.checked ? [...now, service.id] : now.filter((id) => id !== service.id),
                      )
                    }
                  />
                  <span>
                    <span className="block font-semibold">{service.name}</span>
                    <span className="block text-sm leading-5 text-muted">
                      {service.durationMinutes} min · {formatPrice(service.priceCents)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Actions>
            <Button type="submit" disabled={!change.ready || change.sending}>
              {change.sending ? "Saving services…" : "Save services"}
            </Button>
            <a href={back} className={buttonClass("secondary")}>
              Cancel
            </a>
          </Actions>
        </fieldset>
      </form>
    </Screen>
  );
}
