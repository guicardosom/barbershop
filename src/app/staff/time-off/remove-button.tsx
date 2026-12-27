"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useReady } from "../_components/client-parts";
import { removeTimeOffAction } from "../_actions/schedule-actions";

/** Withdraws a request, or removes approved time off (the owner only). */
export function RemoveButton({
  timeOffId,
  label,
  description,
}: {
  timeOffId: string;
  label: string;
  /** Which one, for screen readers. */
  description: string;
}) {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setSending(true);
    setFailed(false);
    let result;
    try {
      result = await removeTimeOffAction({ timeOffId });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    // A full load, so the list is read again (D-91).
    if (result.ok) return window.location.reload();
    setSending(false);
    setFailed(true);
  }

  return (
    <>
      {failed ? (
        <Alert tone="danger" role="alert" title="Something went wrong">
          This may not have been saved. Reload the page to check.
        </Alert>
      ) : null}
      <Button
        variant="secondary"
        onClick={() => void remove()}
        disabled={!ready || sending}
        aria-label={`${label}, ${description}`}
      >
        {label}
      </Button>
    </>
  );
}
