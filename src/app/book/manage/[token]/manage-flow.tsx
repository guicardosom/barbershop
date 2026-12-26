"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { bookableDates, formatDayHeadingAt, formatTime, shopToday } from "@/booking/display";
import type { ManagedBooking } from "@/booking/managed-booking";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowDownIcon, CheckIcon, CrossCircleIcon, PhoneIcon } from "@/components/ui/icons";
import { SHOP } from "@/lib/shop";
import {
  Actions,
  BookingDetails,
  changeDeadline,
  Heading,
  MoveBox,
  Note,
  Screen,
  ShopBox,
} from "../../booking-parts";
import { StepFrame } from "../../frame";
import { BarberChoices } from "../../step-barber";
import { StepTime } from "../../step-time";
import { cancelAction, rescheduleAction } from "./actions";

// The screens behind the private link (docs/design/07-* and 08-*). The current
// screen is in the URL (?view=time), so the browser's Back button works. The
// server decided what is allowed when the page loaded, and checks again on every
// change.

type View = "overview" | "cancel" | "barber" | "time" | "review";
const VIEWS: View[] = ["overview", "cancel", "barber", "time", "review"];
const STEPS = ["Barber", "Date and time", "Review"] as const;
const SAME_SERVICE =
  "Only the time and barber can change. Service, price and length stay the same. For another service, cancel and book again.";

type Problem =
  | { reason: "rate_limited"; retryAfterSeconds: number }
  | { reason: "changed" | "too_late" | "error" };

type Outcome =
  | { kind: "cancelled" }
  | { kind: "rescheduled"; booking: ManagedBooking; previous: ManagedBooking };

type Props = {
  token: string;
  booking: ManagedBooking;
  /** The server's clock when the page was made. */
  nowIso: string;
};

export function ManageFlow({ token, booking, nowIso }: Props) {
  const search = useSearchParams();
  // A barber who cannot do it is not the starting choice: the offered one is.
  const currentBarber = booking.barberUnavailable
    ? (booking.offer?.id ?? "any")
    : booking.barbers.some((b) => b.id === booking.barberId)
      ? booking.barberId
      : "any";

  const [barberId, setBarberId] = useState(currentBarber);
  const [date, setDate] = useState<string | null>(null);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [serverNow, setServerNow] = useState(nowIso);
  const [refreshKey, setRefreshKey] = useState(0);
  const [taken, setTaken] = useState<"slot_taken" | "time_not_offered" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [sending, setSending] = useState(false);
  const [moved, setMoved] = useState(false);
  const [offerTaken, setOfferTaken] = useState(false);

  // What the URL asks for, limited to what this booking allows.
  const asked = VIEWS.find((v) => v === search.get("view")) ?? "overview";
  const canCancel = booking.state === "open" || booking.state === "cancel_only";
  const view: View =
    asked === "cancel"
      ? canCancel
        ? "cancel"
        : "overview"
      : booking.state !== "open"
        ? "overview"
        : asked === "review" && (!startsAt || taken)
          ? "time"
          : asked;

  const headingRef = useRef<HTMLHeadingElement>(null);
  const screen = outcome?.kind ?? view;
  useEffect(() => {
    // StepFrame focuses its own heading; this covers the other screens.
    if (moved) headingRef.current?.focus();
  }, [screen, moved]);

  // Keep the URL on the screen that is shown. Otherwise, after Back to a refused
  // time, picking another would jump straight to the review.
  useEffect(() => {
    // Only a URL that still says what this render saw: just after a push, the
    // search params lag one render behind.
    if (asked === view || new URLSearchParams(window.location.search).get("view") !== asked) return;
    const url = view === "overview" ? window.location.pathname : `?view=${view}`;
    // Not the current state object: Next ignores a call that carries its own.
    const state = window.history.state?.manage ? { manage: true } : null;
    window.history.replaceState(state, "", url);
  }, [asked, view]);

  const onPop = useEffectEvent(() => {
    setMoved(true);
    setProblem(null);
  });
  useEffect(() => {
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function go(next: View) {
    setMoved(true);
    setProblem(null);
    const url = next === "overview" ? window.location.pathname : `?view=${next}`;
    window.history.pushState({ manage: true }, "", url);
  }

  function back(to: View) {
    // Back through the history when the last entry is one of ours.
    if (window.history.state?.manage) {
      setMoved(true);
      setProblem(null);
      window.history.back();
    } else go(to);
  }

  const now = new Date(serverNow);
  const bookable = bookableDates(now);
  const start = new Date(booking.startsAt);
  const chosenDate = date ?? shopToday(start);
  const day = chosenDate >= bookable.first && chosenDate <= bookable.last ? chosenDate : bookable.first;
  const barberName = booking.barbers.find((b) => b.id === barberId)?.name ?? "Any barber";

  async function cancel() {
    setSending(true);
    setProblem(null);
    let result;
    try {
      result = await cancelAction({
        token,
        currentStartsAt: booking.startsAt,
        currentBarberId: booking.barberId,
      });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    setSending(false);
    if (result.ok) {
      setMoved(true);
      setOutcome({ kind: "cancelled" });
    } else if (result.reason === "rate_limited") setProblem(result);
    else setProblem({ reason: result.reason === "too_late" || result.reason === "changed" ? result.reason : "error" });
  }

  /** `offered` accepts the barber offered for the same time, from the first screen. */
  async function reschedule(offered?: string) {
    const to = offered
      ? { barberId: offered, startsAt: booking.startsAt }
      : startsAt
        ? { barberId, startsAt }
        : null;
    if (!to) return;
    setSending(true);
    setProblem(null);
    let result;
    try {
      result = await rescheduleAction({
        token,
        currentStartsAt: booking.startsAt,
        currentBarberId: booking.barberId,
        ...to,
      });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }
    setSending(false);
    if (result.ok) {
      setMoved(true);
      setOutcome({ kind: "rescheduled", booking: { ...booking, ...result.moved }, previous: booking });
    } else if (result.reason === "slot_taken" || result.reason === "time_not_offered") {
      if (offered) {
        setOfferTaken(true);
        // Choosing again starts from anyone who is free.
        setBarberId("any");
        return;
      }
      // Back to the times, with fresh ones. The chosen time stays in `startsAt`
      // for the message; the list no longer offers it.
      setRefreshKey((n) => n + 1);
      go("time");
      setTaken(result.reason);
    } else if (result.reason === "rate_limited") setProblem(result);
    else setProblem({ reason: result.reason });
  }

  if (outcome?.kind === "cancelled") {
    return (
      <Cancelled booking={booking} headingRef={headingRef} title="Booking cancelled">
        Your appointment on {formatDayHeadingAt(start)} at {formatTime(start)} is cancelled. There is
        nothing to pay.
      </Cancelled>
    );
  }

  if (outcome?.kind === "rescheduled") {
    const { booking: next, previous } = outcome;
    const before = new Date(previous.startsAt);
    return (
      <Screen>
        <Heading icon={<CheckIcon className="size-9" />} headingRef={headingRef}>
          Booking rescheduled
        </Heading>
        <BookingDetails booking={next} />
        <Note>
          <strong>Previously:</strong> {previous.barberName}, {formatDayHeadingAt(before)},{" "}
          {formatTime(before)} – {formatTime(new Date(previous.endsAt))}.
          {/* A change of barber alone frees no time worth mentioning. */}
          {previous.startsAt === next.startsAt ? "" : " That time is free again."}
        </Note>
        <Note>
          <strong>Save this page.</strong> You can change or cancel online until{" "}
          {changeDeadline(next.startsAt)} (Toronto time).
        </Note>
        <Actions>
          {/* A full load, so the page reads the booking as it is now. */}
          <a href={`/book/manage/${token}`} className={buttonClass("primary")}>
            Change or cancel
          </a>
          <Link href="/book" className={buttonClass("secondary")}>
            Book another appointment
          </Link>
        </Actions>
      </Screen>
    );
  }

  if (booking.state === "cancelled") {
    return (
      <Cancelled booking={booking} title="This booking was cancelled">
        You opened the link to a booking that was cancelled. It can&apos;t be changed. You can book a
        new appointment.
      </Cancelled>
    );
  }

  if (view === "cancel") {
    return (
      <Screen>
        <Heading headingRef={headingRef}>Cancel this booking?</Heading>
        {problem ? (
          <ProblemAlert problem={problem} button="Yes, cancel booking" />
        ) : (
          <Alert tone="warning" title="This can't be undone">
            The time goes back to other customers. You can book again at any time.
          </Alert>
        )}
        <BookingDetails booking={{ ...booking, customerName: null }} />
        <Actions>
          {problem?.reason === "changed" || problem?.reason === "too_late" ? (
            <Button onClick={() => window.location.assign(window.location.pathname)}>
              Reload page
            </Button>
          ) : (
            <Button onClick={() => back("overview")} disabled={sending}>
              Keep my booking
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={sending || problem?.reason === "changed" || problem?.reason === "too_late"}
            onClick={() => void cancel()}
          >
            {sending ? "Cancelling…" : "Yes, cancel booking"}
          </Button>
        </Actions>
      </Screen>
    );
  }

  const current = (
    <div className="rounded-card bg-sand p-4">
      <p className="text-sm font-semibold leading-5 text-muted">Your current booking</p>
      <p className="font-semibold">
        {booking.serviceName} · {booking.barberName}
      </p>
      <p className="text-muted">
        {formatDayHeadingAt(start)}, {formatTime(start)} – {formatTime(new Date(booking.endsAt))}
      </p>
    </div>
  );
  const frame = {
    focusHeading: moved,
    labels: STEPS,
    rows: [],
    onChangeRow: () => {},
  };

  if (view === "barber") {
    return (
      <StepFrame
        key="barber"
        {...frame}
        step={1}
        heading="Choose a barber"
        onBack={() => back("overview")}
        bar={current}
      >
        <p className="-mt-2 text-muted">{SAME_SERVICE}</p>
        <BarberChoices
          barbers={booking.barbers}
          barberId={barberId}
          currentId={booking.barberId}
          onSelect={(id) => {
            if (id === barberId) return;
            setBarberId(id);
            setStartsAt(null);
          }}
        />
        <div className="mt-auto pt-2">
          <Button onClick={() => go("time")}>Continue</Button>
        </div>
      </StepFrame>
    );
  }

  if (view === "time") {
    const lost = taken && startsAt ? new Date(startsAt) : null;
    return (
      <StepTime
        key="time"
        frame={{ ...frame, onBack: () => back("barber") }}
        step={2}
        service={{
          id: booking.serviceId,
          name: booking.serviceName,
          durationMinutes: booking.durationMinutes,
          priceCents: booking.priceCents,
        }}
        barberId={barberId}
        date={day}
        onDate={(next) => {
          if (next !== day) setStartsAt(null);
          setTaken(null);
          setDate(next);
        }}
        startsAt={taken ? null : startsAt}
        onStartsAt={(next) => {
          setTaken(null);
          setStartsAt(next);
        }}
        serverNow={serverNow}
        onServerNow={setServerNow}
        refreshKey={refreshKey}
        requestHeaders={{ "x-manage-token": token }}
        // Choosing the time the booking already has would change nothing.
        // A barber who cannot do it has no times to hide, and the same time with
        // someone else is exactly what may be wanted.
        hiddenStart={
          !booking.barberUnavailable && (barberId === booking.barberId || barberId === "any")
            ? booking.startsAt
            : undefined
        }
        onContinue={() => go("review")}
        bar={
          <>
            {current}
            <div className="flex items-center justify-between gap-3 rounded-card border-2 border-pine bg-pine-soft px-4 py-2">
              <p>
                <span className="block text-sm font-semibold leading-5 text-muted">New barber</span>
                <span className="font-semibold">{barberName}</span>
              </p>
              <Button variant="text" aria-label="Change barber" onClick={() => back("barber")}>
                Change
              </Button>
            </div>
            {lost ? (
              <Alert
                tone="warning"
                role="alert"
                title={taken === "slot_taken" ? "That time was just taken" : "That time is no longer offered"}
              >
                {taken === "slot_taken"
                  ? `${barberId === "any" ? "No barber is" : `${barberName} is no longer`} free at ${formatTime(lost)} on ${formatDayHeadingAt(lost)}. `
                  : "The shop's times changed. "}
                Pick another time. Your current booking has not changed.
              </Alert>
            ) : null}
          </>
        }
      />
    );
  }

  if (view === "review" && startsAt) {
    const next = new Date(startsAt);
    const stale = problem?.reason === "changed" || problem?.reason === "too_late";
    return (
      <StepFrame
        key="review"
        {...frame}
        step={3}
        heading="Confirm your new time"
        onBack={() => back("time")}
      >
        {problem ? <ProblemAlert problem={problem} button="Confirm new time" /> : null}
        <div className="flex flex-col gap-2">
          <MoveBox
            label="Now"
            title={`${booking.serviceName} · ${booking.barberName}`}
            startsAt={start}
            endsAt={new Date(booking.endsAt)}
          />
          <ArrowDownIcon className="size-6 self-center text-pine" />
          <MoveBox
            label="New"
            title={`${booking.serviceName} · ${barberName}`}
            startsAt={next}
            endsAt={new Date(next.getTime() + booking.durationMinutes * 60_000)}
            chosen
          />
        </div>
        <p className="text-muted">Service, price and length stay the same. You pay in the shop.</p>
        <Actions>
          {stale ? (
            <Button onClick={() => window.location.assign(window.location.pathname)}>
              Reload page
            </Button>
          ) : (
            <Button disabled={sending} onClick={() => void reschedule()}>
              {sending ? "Moving your booking…" : "Confirm new time"}
            </Button>
          )}
          <Button variant="secondary" disabled={sending} onClick={() => go("overview")}>
            {booking.barberUnavailable ? "Back to your booking" : "Keep current time"}
          </Button>
        </Actions>
      </StepFrame>
    );
  }

  if (booking.barberUnavailable) {
    return (
      <BarberAway
        booking={booking}
        headingRef={headingRef}
        problem={problem}
        taken={offerTaken}
        sending={sending}
        onAccept={(offered) => void reschedule(offered)}
        onView={go}
      />
    );
  }

  return <Overview booking={booking} headingRef={headingRef} now={now} onView={go} />;
}

function Overview({
  booking,
  headingRef,
  now,
  onView,
}: {
  booking: ManagedBooking;
  headingRef: React.Ref<HTMLHeadingElement>;
  now: Date;
  onView: (view: View) => void;
}) {
  const call = (
    <a href={SHOP.phoneHref} className={buttonClass("primary")}>
      <PhoneIcon className="size-5" />
      Call {SHOP.phone}
    </a>
  );

  if (booking.state === "past") {
    return (
      <Screen>
        <Heading headingRef={headingRef}>This appointment has passed</Heading>
        <Alert tone="info" title="This booking can't be changed">
          The appointment time has gone by. You can book a new appointment.
        </Alert>
        <BookingDetails booking={booking} status="Past" />
        <Actions>
          <Link href="/book" className={buttonClass("primary")}>
            Book again
          </Link>
        </Actions>
      </Screen>
    );
  }

  const cutoff = changeDeadline(booking.startsAt);
  const today = shopToday(new Date(booking.startsAt)) === shopToday(now);
  return (
    <Screen>
      <Heading headingRef={headingRef}>Your booking</Heading>
      {booking.state === "closed" ? (
        <Alert tone="warning" title="Online changes are closed">
          Changes close 2 hours before the appointment, at{" "}
          {today ? `${cutoff.split(" at ")[1]} today` : cutoff}. To change or cancel, please call the
          shop at {SHOP.phone}.
        </Alert>
      ) : null}
      {booking.state === "cancel_only" ? (
        <Alert tone="warning" title="This booking can't be moved online">
          {booking.serviceName}, or its barbers, are no longer offered online. You can still cancel
          here. To move your booking to another time, please call the shop at {SHOP.phone}.
        </Alert>
      ) : null}
      <BookingDetails booking={booking} status="Booked" />
      {booking.state === "open" ? (
        <>
          <ShopBox />
          <Note>You can change or cancel online until {cutoff} (Toronto time).</Note>
          <Actions>
            <Button onClick={() => onView("barber")}>Reschedule</Button>
            <Button variant="secondary" onClick={() => onView("cancel")}>
              Cancel booking
            </Button>
          </Actions>
          <p className="text-muted">{SAME_SERVICE}</p>
        </>
      ) : (
        <>
          <Actions>
            {call}
            {booking.state === "cancel_only" ? (
              <Button variant="secondary" onClick={() => onView("cancel")}>
                Cancel booking
              </Button>
            ) : null}
          </Actions>
          <ShopBox />
        </>
      )}
    </Screen>
  );
}

/** The booked barber cannot do it (docs/design/07-manage-barber-unavailable-*). */
function BarberAway({
  booking,
  headingRef,
  problem,
  taken,
  sending,
  onAccept,
  onView,
}: {
  booking: ManagedBooking;
  headingRef: React.Ref<HTMLHeadingElement>;
  problem: Problem | null;
  taken: boolean;
  sending: boolean;
  onAccept: (barberId: string) => void;
  onView: (view: View) => void;
}) {
  const start = new Date(booking.startsAt);
  const end = new Date(booking.endsAt);
  const away = booking.barberName;
  const offer = taken ? null : booking.offer;
  const canMove = booking.state === "open";
  const stale = problem?.reason === "changed" || problem?.reason === "too_late";
  const choose = booking.offer ? "Choose another barber or time" : "Choose another time";

  return (
    <Screen>
      <Heading headingRef={headingRef}>Your barber is not available</Heading>
      {problem ? (
        <ProblemAlert problem={problem} button={`Accept ${booking.offer?.name ?? ""}`} />
      ) : taken && booking.offer ? (
        <Alert tone="warning" role="alert" title="That offer was just taken">
          {booking.offer.name} is no longer free at {formatTime(start)}. Your booking has not changed.
          Choose another barber or time, or cancel.
        </Alert>
      ) : offer ? (
        <Alert tone="warning" title={`${away} is not available at your appointment time`}>
          Your booking has not changed yet. {offer.name} is free at the same time.
        </Alert>
      ) : (
        <Alert tone="warning" title={`${away} is not available, and no one else is free`}>
          Your booking has not changed yet. No other barber is free at {formatTime(start)}.
        </Alert>
      )}
      <BookingDetails booking={{ ...booking, barberName: `${away} (not available)`, customerName: null }} />
      {offer ? (
        <MoveBox
          label="Offered"
          title={`${booking.serviceName} · ${offer.name}`}
          startsAt={start}
          endsAt={end}
          chosen
        />
      ) : null}
      <Note>
        You can change or cancel online until {formatDayHeadingAt(start)} at {formatTime(start)}{" "}
        (Toronto time).
      </Note>
      <div className="flex flex-col gap-3">
        {stale ? (
          <Button onClick={() => window.location.assign(window.location.pathname)}>Reload page</Button>
        ) : (
          <>
            {offer && canMove ? (
              <Button disabled={sending} onClick={() => onAccept(offer.id)}>
                {sending ? "Moving your booking…" : `Accept ${offer.name}`}
              </Button>
            ) : null}
            {canMove ? (
              <Button
                variant={offer ? "secondary" : "primary"}
                disabled={sending}
                onClick={() => onView("barber")}
              >
                {choose}
              </Button>
            ) : (
              <a href={SHOP.phoneHref} className={buttonClass("primary")}>
                <PhoneIcon className="size-5" />
                Call {SHOP.phone}
              </a>
            )}
          </>
        )}
        <Button variant="secondary" disabled={sending || stale} onClick={() => onView("cancel")}>
          Cancel booking
        </Button>
      </div>
    </Screen>
  );
}

function Cancelled({
  booking,
  title,
  headingRef,
  children,
}: {
  booking: ManagedBooking;
  title: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
  children: React.ReactNode;
}) {
  return (
    <Screen>
      <Heading icon={<CrossCircleIcon className="size-9" />} tone="neutral" headingRef={headingRef}>
        {title}
      </Heading>
      <p>{children}</p>
      <BookingDetails booking={{ ...booking, customerName: null }} status="Cancelled" />
      <Actions>
        <Link href="/book" className={buttonClass("primary")}>
          Book again
        </Link>
      </Actions>
    </Screen>
  );
}

function ProblemAlert({ problem, button }: { problem: Problem; button: string }) {
  if (problem.reason === "changed" || problem.reason === "too_late") {
    return (
      <Alert tone="warning" role="alert" title="This booking has changed">
        {problem.reason === "changed"
          ? "It was changed or cancelled since you opened this page. Reload to see the latest details."
          : "It is now too close to the appointment to change online. Reload to see the latest details."}
      </Alert>
    );
  }
  if (problem.reason === "rate_limited") {
    const minutes = Math.max(1, Math.ceil(problem.retryAfterSeconds / 60));
    return (
      <Alert tone="danger" role="alert" title="Too many attempts">
        Please wait about {minutes === 1 ? "a minute" : `${minutes} minutes`}, then press {button}{" "}
        again.
      </Alert>
    );
  }
  return (
    <Alert tone="danger" role="alert" title="Something went wrong on our side">
      Your booking was not changed. Try again, or call the shop at {SHOP.phone}.
    </Alert>
  );
}
