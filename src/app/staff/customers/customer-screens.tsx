"use client";

// Finding a customer and erasing their details (D-101). All on one address, so
// no email ever goes into a URL, a history or a server log.
import { useState, type FormEvent } from "react";
import { formatDayHeadingAt, formatTime } from "@/booking/display";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CheckIcon, ChevronLeftIcon, ClockIcon, CrossCircleIcon, InfoIcon } from "@/components/ui/icons";
import type { CustomerMatch, CustomerVisit } from "@/owner/customers";
import { useFocusInvalid, useFocusOn } from "../client-parts";
import { anonymizeCustomerAction, findCustomerAction } from "../owner-actions";
import { Done, useSend } from "../owner-client-parts";
import { Note, SaveFailed } from "../owner-parts";
import { Actions, BackLink, Facts, Screen, Title } from "../staff-parts";

type Found = { email: string; match: CustomerMatch };
type View =
  | { at: "search"; email: string; noMatch: boolean }
  | ({ at: "result" } & Found)
  | ({ at: "confirm"; changed: boolean } & Found)
  | { at: "done"; visits: number };

export function CustomerScreens() {
  const { ready, sending, send } = useSend();
  const [view, setView] = useState<View>({ at: "search", email: "", noMatch: false });
  const [invalid, setInvalid] = useState<{ email?: string }>({});
  const setEmailError = (email?: string) => setInvalid({ email });
  const form = useFocusInvalid(invalid);
  const [failed, setFailed] = useState<object | null>(null);
  // Moves focus to each new screen's message or heading.
  const top = useFocusOn<HTMLDivElement>(failed ?? (view.at === "search" && !view.noMatch ? null : view));

  async function search(email: string) {
    setFailed(null);
    const result = await send(() => findCustomerAction({ email }));
    if (!result.ok) {
      if (result.reason === "invalid_input") setEmailError("Enter an email like name@example.com.");
      else setFailed({});
      return;
    }
    setView(
      result.match
        ? { at: "result", email, match: result.match }
        : { at: "search", email, noMatch: true },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim().toLowerCase();
    const ok = /^\S+@\S+\.\S+$/.test(email);
    setEmailError(ok ? undefined : "Enter an email like name@example.com.");
    if (ok) void search(email);
  }

  async function erase({ email, match }: Found) {
    setFailed(null);
    const result = await send(() => anonymizeCustomerAction({ email, seen: match.customerIds }));
    if (result.ok) return setView({ at: "done", visits: match.visits.length });
    if (result.reason === "confirm") return setView({ at: "confirm", changed: true, email, match: result.match });
    // A visit was booked meanwhile, or the records are gone: look again.
    if (result.reason === "upcoming" || result.reason === "not_found") return search(email);
    setFailed({});
  }

  if (view.at === "done") {
    const { visits } = view;
    return (
      <Done title="Details erased">
        <p>
          The name, email and phone are gone. The {visits} {visits === 1 ? "visit stays" : "visits stay"} on
          record, with no name.
        </p>
        <Note>Emails still waiting to be sent to them were removed.</Note>
        <Actions>
          <Button onClick={() => setView({ at: "search", email: "", noMatch: false })}>
            Search another customer
          </Button>
          <a href="/staff" className={buttonClass("secondary")}>
            Back to staff home
          </a>
        </Actions>
      </Done>
    );
  }

  if (view.at === "search") {
    return (
      <Screen>
        {view.noMatch ? (
          <BackLink href="/staff/customers">Customers</BackLink>
        ) : (
          <BackLink href="/staff">Staff home</BackLink>
        )}
        <Title
          eyebrow="Owner"
          intro={view.noMatch ? undefined : "Use this when a customer asks the shop to delete their details."}
        >
          {view.noMatch ? "No match" : "Customers"}
        </Title>
        <div ref={top} tabIndex={-1} className="outline-none empty:hidden">
          {failed ? (
            <Alert tone="danger" role="alert" title="Something went wrong">
              We couldn&apos;t search. Please try again.
            </Alert>
          ) : view.noMatch ? (
            <Alert tone="info" title="No customer found">
              <span className="break-words">No bookings use {view.email}.</span> Check the spelling and try
              again.
            </Alert>
          ) : null}
        </div>
        <form ref={form} method="post" noValidate onSubmit={submit}>
          <fieldset disabled={sending} className="flex min-w-0 flex-col gap-5">
            <Field
              name="email"
              type="email"
              label="Customer's email"
              hint={view.noMatch ? undefined : "The email they used to book."}
              defaultValue={view.email}
              autoComplete="off"
              error={invalid.email}
            />
            <Button type="submit" disabled={!ready || sending}>
              {sending ? "Searching…" : "Search"}
            </Button>
          </fieldset>
        </form>
      </Screen>
    );
  }

  const { email, match } = view;
  const facts: [string, string][] = [
    ["Email", email],
    ["Names used", match.names.join(", ")],
    ["Phone", match.phone ?? "Not given"],
  ];
  const count = match.visits.length;

  if (view.at === "confirm") {
    const toResult = () => {
      setFailed(null);
      setView({ at: "result", email, match });
    };
    return (
      <Screen>
        <div>
          <Button variant="text" onClick={toResult} disabled={sending} className="-ml-1">
            <ChevronLeftIcon className="size-5" />
            Customer found
          </Button>
        </div>
        <Title eyebrow="Owner">Erase these details?</Title>
        <Facts rows={facts} />
        <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none">
          {failed ? <SaveFailed /> : null}
          {view.changed ? (
            <Alert tone="warning" role="alert" title="The records changed">
              This customer&apos;s records changed since you looked. Nothing was erased. Please review again.
            </Alert>
          ) : (
            <Alert tone="warning" title="This can't be undone">
              Their name, email and phone are erased for good. Their {count} {count === 1 ? "visit stays" : "visits stay"}{" "}
              on record, with no name.
            </Alert>
          )}
        </div>
        <Actions>
          {view.changed ? (
            <>
              <Button onClick={toResult}>Review again</Button>
              <a href="/staff" className={buttonClass("secondary")}>
                Back to staff home
              </a>
            </>
          ) : (
            <>
              <Button onClick={toResult} disabled={sending}>
                Keep details
              </Button>
              <Button variant="secondary" onClick={() => void erase(view)} disabled={sending}>
                {sending ? "Erasing details…" : "Yes, erase details"}
              </Button>
            </>
          )}
        </Actions>
      </Screen>
    );
  }

  const again = (variant: "primary" | "secondary") => (
    <Button variant={variant} onClick={() => setView({ at: "search", email: "", noMatch: false })}>
      Search again
    </Button>
  );
  return (
    <Screen>
      <BackLink href="/staff/customers">Customers</BackLink>
      <div ref={top} tabIndex={-1} className="flex flex-col gap-6 outline-none">
        <Title eyebrow="Owner" intro="The visits below stay on record.">
          Customer found
        </Title>
        {match.upcoming ? (
          <Alert tone="warning" role="alert" title="Can't erase yet">
            This customer has a visit still to come, so nothing can be erased. They can cancel it by their
            private link, or you can try again after the visit.
          </Alert>
        ) : null}
      </div>
      <Facts rows={facts} />
      <h2>Visits</h2>
      <ul className="flex flex-col gap-3">
        {match.visits.map((visit) => (
          <Visit key={visit.id} visit={visit} />
        ))}
      </ul>
      <Actions>
        {match.upcoming ? (
          <>
            {again("primary")}
            <a href="/staff" className={buttonClass("secondary")}>
              Back to staff home
            </a>
          </>
        ) : (
          <>
            <Button onClick={() => setView({ at: "confirm", changed: false, email, match })}>Erase details</Button>
            {again("secondary")}
          </>
        )}
      </Actions>
    </Screen>
  );
}

function Visit({ visit }: { visit: CustomerVisit }) {
  // The server refuses on the same rule: booked and not ended.
  const toCome = visit.status === "booked" && new Date(visit.endsAt) > new Date();
  const [label, Icon] = toCome
    ? (["Still to come", ClockIcon] as const)
    : visit.status === "completed"
      ? (["Completed", CheckIcon] as const)
      : visit.status === "cancelled"
        ? (["Cancelled", CrossCircleIcon] as const)
        : visit.status === "no_show"
          ? (["No-show", CrossCircleIcon] as const)
          : (["Not marked", InfoIcon] as const);
  return (
    <li className={`rounded-card border border-line p-4 ${toCome ? "bg-pine-soft" : "bg-cream"}`}>
      <p className="font-semibold">
        {formatDayHeadingAt(visit.startsAt)} · {formatTime(visit.startsAt)}
      </p>
      <p className="text-muted">
        {visit.serviceName} · {visit.barberName}
      </p>
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="size-5 shrink-0" />
        {label}
      </p>
    </li>
  );
}
