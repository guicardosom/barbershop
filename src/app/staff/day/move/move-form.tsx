"use client";

import { useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { useFocusOn, useReady } from "../../_components/client-parts";
import { reassignAction } from "../../_actions/schedule-actions";
import { Actions, BackLink, Facts, Screen, Title } from "../../_components/staff-parts";

export function MoveForm({
  appointmentId,
  current,
  to,
  back,
  rows,
}: {
  appointmentId: string;
  /** The booking as this screen shows it. */
  current: { startsAt: string; barberId: string };
  to: { id: string; name: string };
  back: string;
  rows: [string, ReactNode][];
}) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<"changed" | "error" | null>(null);
  const alertBox = useFocusOn<HTMLDivElement>(problem);

  async function move() {
    setSending(true);
    setProblem(null);
    let result;
    try {
      result = await reassignAction({
        appointmentId,
        barberId: to.id,
        currentStartsAt: current.startsAt,
        currentBarberId: current.barberId,
      });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    if (result.ok) return window.location.assign(back);
    setSending(false);
    setProblem(result.reason === "error" ? "error" : "changed");
  }

  return (
    <Screen>
      <BackLink href={back}>Day view</BackLink>
      <Title eyebrow="Owner">Move to {to.name}?</Title>
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {problem === "changed" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            The booking changed, or {to.name} is no longer free. Go back to the day view.
          </Alert>
        ) : problem === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            Your change was not saved. Try again.
          </Alert>
        ) : null}
      </div>
      <Facts rows={rows} />
      <Alert tone="info" title="The time stays the same">
        Only the barber changes. Nothing is cancelled.
      </Alert>
      <Actions>
        <Button onClick={() => void move()} disabled={!ready || sending || problem === "changed"}>
          {sending ? "Moving…" : `Move to ${to.name}`}
        </Button>
        <a href={back} className={buttonClass("secondary")}>
          Cancel
        </a>
      </Actions>
    </Screen>
  );
}
