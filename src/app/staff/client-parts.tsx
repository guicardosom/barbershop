"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * False until the page has its scripts. A form's button stays off until then,
 * so nobody submits it the browser's own way, which would do nothing useful.
 */
export function useReady(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/** Moves focus to the element whenever `signal` goes up, so it is read out. */
export function useFocusOn<T extends HTMLElement>(signal: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (signal) ref.current?.focus();
  }, [signal]);
  return ref;
}
