"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { resetPasswordAction } from "../../../_actions/actions";
import { useFocusOn, useReady } from "../../../_components/client-parts";
import { Actions, BackLink, Screen, Title } from "../../../_components/staff-parts";
import { PasswordShown } from "../password-shown";

type Result = Awaited<ReturnType<typeof resetPasswordAction>>;

export function ResetForm({ name, userId, email }: { name: string; userId: string; email: string }) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(result && result.status !== "reset");

  async function reset() {
    setSending(true);
    setResult(null);
    try {
      setResult(await resetPasswordAction(userId));
    } catch {
      setResult({ status: "error" });
    }
    setSending(false);
  }

  if (result?.status === "reset") {
    return (
      <PasswordShown
        title="Password reset"
        intro={`${name} was signed out on every device.`}
        name={name}
        email={email}
        password={result.password}
      />
    );
  }

  return (
    <Screen>
      <BackLink href="/staff/accounts">Staff accounts</BackLink>
      <Title eyebrow="Owner">Reset {name}&apos;s password?</Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {result?.status === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The password was not reset. Try again in a moment.
          </Alert>
        ) : result?.status === "not_found" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            {name} no longer has this account. Go back to staff accounts.
          </Alert>
        ) : null}
      </div>
      <Alert tone="info" title="What happens">
        {name} is signed out on every device. Their bookings are not affected. You get a new password to
        give them.
      </Alert>
      <Actions>
        <Button onClick={reset} disabled={!ready || sending}>
          {sending ? "Resetting password…" : "Reset password"}
        </Button>
        <a href="/staff/accounts" className={buttonClass("secondary")}>
          Cancel
        </a>
      </Actions>
    </Screen>
  );
}
