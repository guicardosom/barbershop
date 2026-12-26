"use client";

import { useState } from "react";
import type { Affected } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFocusOn, useReady } from "../../_components/client-parts";
import { approveTimeOffAction, refuseTimeOffAction } from "../../_actions/schedule-actions";
import { Actions, BackLink, Facts, Screen, Title } from "../../_components/staff-parts";
import { AffectedList, affectedTitle, NOTHING_CANCELLED } from "../parts";

const LIST = "/staff/time-off/requests";

export function ReviewForm({
  timeOffId,
  affected: shown,
  rows,
}: {
  timeOffId: string;
  affected: Affected[];
  rows: [string, string][];
}) {
  const ready = useReady();
  const [affected, setAffected] = useState(shown);
  const [sending, setSending] = useState<"approve" | "refuse" | null>(null);
  const [problem, setProblem] = useState<"changed" | "decided" | "error" | null>(null);
  // Focus the warning again each time the list changes.
  const [attempt, setAttempt] = useState(0);
  const alertBox = useFocusOn<HTMLDivElement>(attempt);

  async function decide(decision: "approve" | "refuse") {
    setSending(decision);
    setProblem(null);
    let result;
    try {
      result =
        decision === "approve"
          ? await approveTimeOffAction({ timeOffId, seen: affected.map((a) => a.id) })
          : await refuseTimeOffAction({ timeOffId });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a fresh list (D-91)
    if (result.ok) return window.location.assign(LIST);
    setSending(null);
    setAttempt((n) => n + 1);
    if (result.reason === "confirm") {
      setAffected(result.affected);
      setProblem("changed");
    } else setProblem(result.reason === "error" ? "error" : "decided");
  }

  return (
    <Screen>
      <BackLink href={LIST}>Time off requests</BackLink>
      <Title eyebrow="Owner">Review time off</Title>
      <Facts rows={rows} />
      <div ref={alertBox} tabIndex={-1} className="outline-none empty:hidden">
        {problem === "changed" ? (
          <Alert tone="warning" role="alert" title="The bookings changed">
            Bookings were added or moved since you opened this page. Please review the list again, then
            approve or refuse.
          </Alert>
        ) : problem === "decided" ? (
          <Alert tone="warning" role="alert" title="This has changed">
            This request was withdrawn, already decided, or its dates have passed. Go back to the list.
          </Alert>
        ) : problem === "error" ? (
          <Alert tone="danger" role="alert" title="Something went wrong">
            Your decision was not saved. Try again.
          </Alert>
        ) : null}
      </div>
      <h2>{affectedTitle(affected.length)}</h2>
      <p className="text-muted">{affected.length > 0 ? NOTHING_CANCELLED : "Approving changes no bookings."}</p>
      {affected.length > 0 ? <AffectedList affected={affected} /> : null}
      <Actions>
        <Button onClick={() => void decide("approve")} disabled={!ready || sending !== null}>
          {sending === "approve" ? "Approving…" : "Approve"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void decide("refuse")}
          disabled={!ready || sending !== null}
        >
          {sending === "refuse" ? "Refusing…" : "Refuse"}
        </Button>
      </Actions>
    </Screen>
  );
}
