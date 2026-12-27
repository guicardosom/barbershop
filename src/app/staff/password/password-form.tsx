"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CheckIcon } from "@/components/ui/icons";
import { Heading } from "../../book/booking-parts";
import { changePasswordAction } from "../_actions/actions";
import { useFocusOn, useReady } from "../_components/client-parts";
import { Actions, BackLink, Screen, Title } from "../_components/staff-parts";

type Result = Awaited<ReturnType<typeof changePasswordAction>>;

export function PasswordForm() {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result);
  const done = useFocusOn<HTMLHeadingElement>(result?.status === "changed");

  const fields: { currentPassword?: string; newPassword?: string; confirmPassword?: string } =
    result?.status === "invalid"
      ? result.fields
      : result?.status === "wrong_password"
        ? { currentPassword: "Current password is wrong." }
        : {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSending(true);
    setResult(null);
    let next: Result;
    try {
      next = await changePasswordAction(Object.fromEntries(data));
    } catch {
      next = { status: "error" };
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a fresh page for a signed-out visitor
    if (next.status === "signed_out") return window.location.assign("/staff/sign-in");
    setSending(false);
    setResult(next);
  }

  if (result?.status === "changed") {
    return (
      <Screen>
        <Heading icon={<CheckIcon className="size-9" />} headingRef={done}>
          Password changed
        </Heading>
        <p>You were signed out on your other devices. You stay signed in here.</p>
        <a href="/staff" className={buttonClass("primary")}>
          Back to staff home
        </a>
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink href="/staff">Staff home</BackLink>
      <Title eyebrow="Shop staff">Change password</Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {result?.status === "too_many_attempts" ? (
          <Alert tone="warning" role="alert" title="Too many attempts">
            Wait a few minutes, then try again.
          </Alert>
        ) : result?.status === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            Your password was not changed. Try again in a moment.
          </Alert>
        ) : null}
      </div>
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field
          name="currentPassword"
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={fields.currentPassword}
        />
        <Field
          name="newPassword"
          label="New password"
          hint="At least 12 characters."
          type="password"
          autoComplete="new-password"
          error={fields.newPassword}
        />
        <Field
          name="confirmPassword"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={fields.confirmPassword}
        />
        <Actions>
          <Button type="submit" disabled={!ready || sending}>
            {sending ? "Changing password…" : "Change password"}
          </Button>
          <a href="/staff" className={buttonClass("secondary")}>
            Cancel
          </a>
        </Actions>
      </form>
    </Screen>
  );
}
