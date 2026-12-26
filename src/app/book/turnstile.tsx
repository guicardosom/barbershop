"use client";

import { useEffect, useRef, useState } from "react";

// Cloudflare Turnstile, rendered explicitly into a box that takes no space
// (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/).
// Cloudflare draws the widget and decides its size, so this only gives it
// room (65 px) while a challenge shows, and reports what happened. The widget
// is invisible otherwise, so there is no permanent gap. The script loads here and nowhere else: not on the
// confirmation page. A token lasts 300 seconds and can be checked once, so the
// parent asks for a new widget (`attempt`) after every submit and every failure.
//
// The server checks the token with Cloudflare before it books (src/lib/turnstile.ts).

export type TurnstileStatus = "loading" | "ready" | "failed" | "expired";

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const LOAD_TIMEOUT_MS = 15_000;

function loadApi(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>("script[data-turnstile-api]");
    if (!script) {
      script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.dataset.turnstileApi = "true";
      document.head.appendChild(script);
    }
    const pending = script;
    const timer = window.setTimeout(() => {
      pending.remove();
      reject(new Error("timeout"));
    }, LOAD_TIMEOUT_MS);
    pending.addEventListener("load", () => {
      window.clearTimeout(timer);
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error("missing"));
    });
    pending.addEventListener("error", () => {
      window.clearTimeout(timer);
      pending.remove(); // so a retry loads it again
      reject(new Error("load"));
    });
  });
}

type Props = {
  /** The public site key, or null when it is not set up. */
  siteKey: string | null;
  /** Change this to remove the widget and render a new one (retry, or a fresh token). */
  attempt: number;
  onToken: (token: string | null) => void;
  onStatus: (status: TurnstileStatus) => void;
};

export function Turnstile({ siteKey, attempt, onToken, onStatus }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [interactive, setInteractive] = useState(false);
  const callbacks = useRef({ onToken, onStatus });
  useEffect(() => {
    callbacks.current = { onToken, onStatus };
  });

  useEffect(() => {
    const container = box.current;
    if (!siteKey || !container) return;
    let cancelled = false;
    let widgetId: string | null = null;

    const report = (status: TurnstileStatus, token: string | null) => {
      if (cancelled) return;
      setInteractive(false);
      callbacks.current.onToken(token);
      callbacks.current.onStatus(status);
    };

    loadApi()
      .then((api) => {
        if (cancelled) return;
        widgetId = api.render(container, {
          sitekey: siteKey,
          theme: "light",
          // Invisible unless Cloudflare needs the visitor to do something.
          appearance: "interaction-only",
          // Tell the visitor when the token ran out, instead of renewing silently.
          "refresh-expired": "manual",
          "before-interactive-callback": () => {
            if (!cancelled) setInteractive(true);
          },
          "after-interactive-callback": () => {
            if (!cancelled) setInteractive(false);
          },
          callback: (token: string) => report("ready", token),
          "error-callback": () => report("failed", null),
          "expired-callback": () => report("expired", null),
          "timeout-callback": () => report("failed", null),
          "unsupported-callback": () => report("failed", null),
        });
      })
      .catch(() => report("failed", null));

    return () => {
      cancelled = true;
      setInteractive(false);
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, attempt]);

  return (
    // Inside a flex column with a gap: -mt-5 cancels the gap of the empty item.
    <div className={interactive ? "" : "-mt-5"}>
      {/* Read out when a challenge appears, so it is not missed. */}
      <p role="status" className={interactive ? "mb-2 font-semibold" : "sr-only"}>
        {interactive ? "Please complete the bot check below." : ""}
      </p>
      <div ref={box} className={interactive ? "min-h-[65px]" : ""} />
    </div>
  );
}
