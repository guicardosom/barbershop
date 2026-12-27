"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { InfoIcon } from "@/components/ui/icons";
import { createAccountAction, type CreateOutcome } from "../../../_actions/actions";
import { useFocusOn, useReady } from "../../../_components/client-parts";
import { Actions, BackLink, Facts, Screen, Title } from "../../../_components/staff-parts";
import { PasswordShown } from "../password-shown";

export function CreateForm({ barberId, name, hidden }: { barberId: string; name: string; hidden: boolean }) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<CreateOutcome | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(
    result?.status === "error" || result?.status === "barber_unavailable",
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setSending(true);
    setResult(null);
    try {
      setResult(await createAccountAction({ barberId, email }));
    } catch {
      setResult({ status: "error" });
    }
    setSending(false);
  }

  if (result?.status === "created") {
    return (
      <PasswordShown
        title="Account created"
        intro={`${name} can now sign in.`}
        name={name}
        email={result.email}
        password={result.password}
      />
    );
  }

  return (
    <Screen>
      <BackLink href="/staff/accounts">Staff accounts</BackLink>
      <Title eyebrow="Owner">Create account</Title>
      {hidden ? (
        <div className="flex gap-3 rounded-card bg-sand p-4">
          <InfoIcon className="size-6 shrink-0 text-pine" />
          <p>
            <strong>{name} is hidden from online booking.</strong> Creating the account makes {name}{" "}
            bookable again.
          </p>
        </div>
      ) : null}
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {result?.status === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The account was not created. Try again in a moment.
          </Alert>
        ) : result?.status === "barber_unavailable" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            {name} already has a login. Go back to staff accounts.
          </Alert>
        ) : null}
      </div>
      <Facts rows={[["Barber", name]]} />
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field
          name="email"
          label="Email"
          hint={`${name} will sign in with this email.`}
          type="email"
          inputMode="email"
          // The owner is typing someone else's address.
          autoComplete="off"
          error={result?.status === "invalid" ? result.email : undefined}
        />
        <Actions>
          <Button type="submit" disabled={!ready || sending}>
            {sending ? "Creating account…" : "Create account"}
          </Button>
          <a href="/staff/accounts" className={buttonClass("secondary")}>
            Cancel
          </a>
        </Actions>
      </form>
    </Screen>
  );
}
