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

/** After a refused submit, moves focus to the form's first invalid field. */
export function useFocusInvalid(errors: object) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return ref;
}

/** Moves focus to the element whenever `signal` goes up, so it is read out. */
export function useFocusOn<T extends HTMLElement>(signal: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (signal) ref.current?.focus();
  }, [signal]);
  return ref;
}
