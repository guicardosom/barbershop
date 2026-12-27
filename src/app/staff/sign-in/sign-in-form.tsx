"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { signInAction } from "../_actions/actions";
import { useFocusOn, useReady } from "../_components/client-parts";

type Result = Awaited<ReturnType<typeof signInAction>>;

const ALERTS = {
  wrong_details: { tone: "danger", title: "Wrong email or password", text: "Check both and try again." },
  too_many_attempts: {
    tone: "warning",
    title: "Too many attempts",
    text: "Wait a few minutes, then try again.",
  },
  error: {
    tone: "danger",
    title: "Something went wrong",
    text: "You were not signed in. Try again in a moment.",
  },
} as const;

export function SignInForm() {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result);

  const fields = result?.status === "invalid" ? result.fields : {};
  const alert = result && result.status in ALERTS ? ALERTS[result.status as keyof typeof ALERTS] : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSending(true);
    setResult(null);
    let next: Result;
    try {
      next = await signInAction({ email: data.get("email"), password: data.get("password") });
    } catch {
      next = { status: "error" };
    }
    // A full page load: nothing of this form, password included, is kept.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- on purpose
    if (next.status === "signed_in") return window.location.assign("/staff");
    setSending(false);
    setResult(next);
  }

  return (
    <>
      {alert ? (
        <div ref={alertBox} tabIndex={-1} className="outline-none">
          <Alert tone={alert.tone} role="alert" title={alert.title}>
            {alert.text}
          </Alert>
        </div>
      ) : null}
      {/* method="post": a submit before the scripts load must not put the password in the address. */}
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field name="email" label="Email" type="email" inputMode="email" autoComplete="username" error={fields.email} />
        <Field
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={fields.password}
        />
        <Button type="submit" disabled={!ready || sending}>
          {sending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </>
  );
}
