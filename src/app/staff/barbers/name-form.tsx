"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useFocusInvalid, useFocusOn } from "../client-parts";
import { createBarberAction, renameBarberAction } from "../owner-actions";
import { Done, useSend } from "../owner-client-parts";
import { Note, SaveFailed } from "../owner-parts";
import { Actions, BackLink, Screen, Title } from "../staff-parts";

/** Adds a barber, or renames the one given. */
export function NameForm({ barber }: { barber?: { id: string; name: string } }) {
  const { ready, sending, send } = useSend();
  // An object, so the same message twice moves the focus again.
  const [invalid, setInvalid] = useState<{ error?: string }>({});
  const { error } = invalid;
  const setError = (message?: string) => setInvalid({ error: message });
  const [failed, setFailed] = useState<{ lost: boolean } | null>(null);
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(failed);
  const form = useFocusInvalid(invalid);
  const back = barber ? `/staff/barbers/${barber.id}` : "/staff/barbers";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim();
    const found = !name ? "Enter a name." : name.length > 60 ? "Use 60 characters or fewer." : undefined;
    setError(found);
    setFailed(null);
    if (found) return;
    const result = await send(() =>
      barber ? renameBarberAction({ barberId: barber.id, name }) : createBarberAction({ name }),
    );
    if (result.ok) setSaved({ id: result.id, name });
    else if (result.reason === "duplicate_name") setError("That name is already used. Pick another.");
    else setFailed({ lost: result.reason === "lost" });
  }

  if (saved && barber) {
    return (
      <Done title="Name saved">
        <p>
          {barber.name} is now {saved.name} on the booking pages. The name on their login did not change.
        </p>
        <a href={back} className={buttonClass("primary")}>
          Back to {saved.name}
        </a>
      </Done>
    );
  }
  if (saved) {
    const path = `/staff/barbers/${saved.id}`;
    return (
      <Done title="Barber added">
        <p>{saved.name} is on the list.</p>
        <Alert tone="warning" title={`${saved.name} can't be booked yet`}>
          Customers can&apos;t book {saved.name} until you set their services and weekly hours.
        </Alert>
        <Note>Logins are made on Staff accounts.</Note>
        <div className="flex flex-col gap-3">
          <a href={`${path}/services`} className={buttonClass("primary")}>
            Set services
          </a>
          <a href={`${path}/hours`} className={buttonClass("secondary")}>
            Set weekly hours
          </a>
          <a href="/staff/barbers" className={buttonClass("secondary")}>
            Back to barbers
          </a>
        </div>
      </Done>
    );
  }

  return (
    <Screen>
      <BackLink href={back}>{barber?.name ?? "Barbers"}</BackLink>
      <Title eyebrow="Owner" intro={barber ? undefined : "Just the name for now."}>
        {barber ? `Rename ${barber.name}` : "Add barber"}
      </Title>
      {barber ? (
        <Note>The name on their login does not change.</Note>
      ) : null}
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {failed ? <SaveFailed what={barber ? "save the name" : "add the barber"} lost={failed.lost} /> : null}
      </div>
      <form ref={form} method="post" noValidate onSubmit={submit}>
        <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
          <Field
            name="name"
            label="Name"
            hint="Up to 60 characters."
            defaultValue={barber?.name}
            autoComplete="off"
            error={error}
          />
          <Actions>
            <Button type="submit" disabled={!ready || sending}>
              {barber ? (sending ? "Saving name…" : "Save name") : sending ? "Adding barber…" : "Add barber"}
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
