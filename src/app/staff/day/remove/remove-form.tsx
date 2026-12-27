"use client";

import { useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn, useReady } from "../../_components/client-parts";
import { removeWalkInAction } from "../../_actions/schedule-actions";
import { Actions, BackLink, Facts, Screen, Title } from "../../_components/staff-parts";

export function RemoveForm({
  appointmentId,
  back,
  eyebrow,
  rows,
}: {
  appointmentId: string;
  back: string;
  eyebrow: string;
  rows: [string, ReactNode][];
}) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const alertBox = useFocusOn<HTMLDivElement>(failed);

  async function remove() {
    setSending(true);
    setFailed(false);
    let result;
    try {
      result = await removeWalkInAction({ appointmentId });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    if (result.ok) return window.location.assign(back);
    setSending(false);
    setFailed(true);
  }

  return (
    <Screen>
      <BackLink href={back}>Day view</BackLink>
      <Title eyebrow={eyebrow}>Remove this walk-in?</Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {failed ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            The walk-in may not have been removed. Go back to the day view to check.
          </Alert>
        ) : null}
      </div>
      <Facts rows={rows} />
      <Alert tone="warning" title="This can't be undone">
        The walk-in is taken off the schedule and the time is free again.
      </Alert>
      <Actions>
        <a href={back} className={buttonClass("primary")}>
          Keep walk-in
        </a>
        <Button variant="secondary" onClick={() => void remove()} disabled={!ready || sending}>
          {sending ? "Removing…" : "Yes, remove walk-in"}
        </Button>
      </Actions>
    </Screen>
  );
}
