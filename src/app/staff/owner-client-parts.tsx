"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon } from "@/components/ui/icons";
import { Heading } from "../book/booking-parts";
import { useReady } from "./client-parts";
import { Screen } from "./staff-parts";

/**
 * Runs one action at a time. A thrown call reads as `{ ok: false, reason: "lost" }`:
 * the answer never came, so the change may have been saved.
 */
export function useSend() {
  const ready = useReady();
  const [sending, setSending] = useState(false);
  async function send<T>(action: () => Promise<T>) {
    setSending(true);
    let answer: T | { ok: false; reason: "lost" };
    try {
      answer = await action();
    } catch {
      answer = { ok: false, reason: "lost" };
    }
    setSending(false);
    return answer;
  }
  return { ready, sending, send };
}

/** The screen after something was saved. Its heading takes the focus. */
export function Done({ title, children }: { title: string; children: ReactNode }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <Screen>
      <Heading icon={<CheckIcon className="size-8" />} headingRef={headingRef}>
        {title}
      </Heading>
      {children}
    </Screen>
  );
}
