// Pieces of the staff screens (docs/design/10-* to 13-*). No state and no server
// code. The card itself is the same one as the customer screens.
//
// Links between staff pages are plain <a>, a full page load, on purpose. A
// client-side navigation keeps the screen that was left (Cache Components), so
// Back would show a stale list or bring back a new password.
import type { ReactNode, Ref } from "react";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { Screen } from "../../book/booking-parts";

export { Screen } from "../../book/booking-parts";

/** Under the content: stacked on phones, side by side from 768 px. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 md:flex-row">{children}</div>;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div>
      <a
        href={href}
        className="-ml-1 inline-flex min-h-11 items-center gap-2 font-semibold text-pine underline underline-offset-4"
      >
        <ChevronLeftIcon className="size-5" />
        {children}
      </a>
    </div>
  );
}

/** The small line, the page's heading and the sentence under it. */
export function Title({
  eyebrow,
  children,
  intro,
  headingRef,
}: {
  eyebrow: string;
  children: ReactNode;
  intro?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div>
      <p className="text-sm font-semibold leading-5 text-copper">{eyebrow}</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-1 outline-none">
        {children}
      </h1>
      {intro ? <p className="mt-2 text-muted">{intro}</p> : null}
    </div>
  );
}

/** Label and value rows in a box. */
export function Facts({ rows, strong }: { rows: [label: string, value: ReactNode][]; strong?: boolean }) {
  return (
    <dl
      className={`rounded-card bg-cream px-4 ${strong ? "border-2 border-pine" : "border border-line"}`}
    >
      {rows.map(([label, value]) => (
        <div key={label} className="border-b border-line py-3 last:border-b-0">
          <dt className="text-sm leading-5 text-muted">{label}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Loading() {
  return (
    <Screen>
      <p role="status">Loading…</p>
    </Screen>
  );
}
