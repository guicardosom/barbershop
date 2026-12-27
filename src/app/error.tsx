"use client";

import { useEffect, useRef } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { SHOP } from "@/lib/shop";

// The page for an unexpected failure. It shows nothing about the error: the
// message could hold personal data, and the server has already logged its type.
export default function ErrorPage({ retry }: { retry: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-6">
      <h1 ref={headingRef} tabIndex={-1} className="outline-none">
        Something went wrong
      </h1>
      <p>
        Please try again. If it keeps happening, call the shop at {SHOP.phone}.
      </p>
      <Button className="mt-2" onClick={() => retry()}>
        Try again
      </Button>
      {/* A full load, which also clears whatever failed. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className={buttonClass("secondary")}>
        Back to the home page
      </a>
    </div>
  );
}
