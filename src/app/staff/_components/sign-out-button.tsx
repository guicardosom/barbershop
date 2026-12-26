"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signOutAction } from "../_actions/actions";
import { useReady } from "./client-parts";

export function SignOutButton() {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setSending(true);
    setFailed(false);
    const result = await signOutAction().catch(() => ({ status: "error" }) as const);
    // A full page load, so no staff page stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- on purpose
    if (result.status === "signed_out") return window.location.assign("/staff/sign-in");
    setSending(false);
    setFailed(true);
  }

  return (
    <div className="w-full">
      <Button variant="secondary" onClick={signOut} disabled={!ready || sending}>
        {sending ? "Signing out…" : "Sign out"}
      </Button>
      <p role="alert" className="mt-2 text-sm font-semibold text-danger empty:hidden">
        {failed ? "You are still signed in. Try again." : ""}
      </p>
    </div>
  );
}
