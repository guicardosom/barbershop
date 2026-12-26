"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { CopyIcon } from "@/components/ui/icons";
import { Actions, Facts, Screen, Title } from "../../_components/staff-parts";

// The only time a new password is on screen. "Done" is a full page load, so the
// password does not stay in the app's memory.
export function PasswordShown({
  title,
  intro,
  name,
  email,
  password,
}: {
  title: string;
  intro: string;
  name: string;
  email: string;
  password: string;
}) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <Screen>
      <Title eyebrow="Owner" intro={intro} headingRef={headingRef}>
        {title}
      </Title>
      <Alert tone="warning" title="Copy this password now">
        It won&apos;t be shown again. Give it to {name} yourself and ask them to change it after signing in.
      </Alert>
      <Facts
        strong
        rows={[
          ["Email", email],
          ["Password", <span key="password" className="text-xl tracking-wide">{password}</span>],
        ]}
      />
      <Actions>
        <Button variant="secondary" onClick={copy}>
          <CopyIcon className="size-5" />
          {copied === "yes" ? "Copied" : "Copy password"}
        </Button>
        <a href="/staff/accounts" className={buttonClass("primary")}>
          Done
        </a>
      </Actions>
      <p role="status" className="text-sm text-muted empty:hidden">
        {copied === "yes"
          ? "Password copied."
          : copied === "failed"
            ? "Could not copy. Select the password and copy it yourself."
            : ""}
      </p>
    </Screen>
  );
}
