"use client";

// Saving a change that may leave bookings without their barber: the server
// refuses until the owner has been shown exactly those bookings (D-99).
import { useState } from "react";
import type { Affected } from "@/booking/needs-barber";
import type { BarberChangeResult } from "@/owner/barbers";
import { useSend } from "../owner-client-parts";

export function useBarberChange(
  action: (seen: string[]) => Promise<BarberChangeResult | { ok: false; reason: "error" }>,
  /** Already on screen before the first save. */
  shown: Affected[] | null = null,
) {
  const { ready, sending, send } = useSend();
  const [affected, setAffected] = useState(shown);
  const [changed, setChanged] = useState<object | null>(null);
  const [failed, setFailed] = useState<{ lost: boolean } | null>(null);
  const [saved, setSaved] = useState<Affected[] | null>(null);

  async function save() {
    setFailed(null);
    setChanged(null);
    const result = await send(() => action((affected ?? []).map((a) => a.id)));
    if (result.ok) return setSaved(result.affected);
    if (result.reason !== "confirm") return setFailed({ lost: result.reason === "lost" });
    if (affected) setChanged({});
    setAffected(result.affected);
  }

  /** Back to the form: the next save starts over. */
  function reset() {
    setAffected(shown);
    setChanged(null);
    setFailed(null);
  }

  return { ready, sending, affected, changed, failed, saved, save, reset };
}
