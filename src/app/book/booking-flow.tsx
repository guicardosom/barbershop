"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  bookableDates,
  formatDayHeadingAt,
  formatPrice,
  formatTime,
  formatWhen,
} from "@/booking/display";
import type { FieldErrors } from "@/booking/submit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SHOP } from "@/lib/shop";
import { submitBooking } from "./actions";
import { StepBarber } from "./step-barber";
import { StepDetails } from "./step-details";
import { StepService } from "./step-service";
import { StepTime } from "./step-time";
import { Turnstile, type TurnstileStatus } from "./turnstile";
import {
  STEP_OF_ROW,
  type BarberOption,
  type Details,
  type Notice,
  type ServiceOption,
  type SummaryKey,
  type SummaryRow,
} from "./types";

type Props = {
  services: ServiceOption[];
  barbersByService: Record<string, BarberOption[]>;
  /** The server's clock when the page was made. Today and the booking window come from it. */
  nowIso: string;
  /** Turnstile's public site key, or null when it is not set up. */
  siteKey: string | null;
};

/** What is wrong with the whole form, apart from single fields. */
type FormAlert = "error" | "rate_limited" | "bot_check";

const BOT_WAIT_MS = 15_000;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_SHAPE = /^[0-9+()\-.\s]+$/;

// The browser checks the same things the server does, for quick feedback. The
// server checks everything again and is the one that counts.
function validate(details: Details): FieldErrors {
  const errors: FieldErrors = {};
  const name = details.name.trim();
  const email = details.email.trim();
  const phone = details.phone.trim();
  if (!name) errors.name = "Enter your name";
  else if (name.length > 100) errors.name = "Use 100 characters or fewer for your name";
  if (!EMAIL_SHAPE.test(email)) errors.email = "Enter an email like name@example.com";
  else if (email.length > 254) errors.email = "That email address is too long";
  if (phone && !PHONE_SHAPE.test(phone)) errors.phone = "Use digits, spaces and + ( ) - . only";
  else if (phone.length > 30) errors.phone = "Use 30 characters or fewer for your phone number";
  return errors;
}

export function BookingFlow({ services, barbersByService, nowIso, siteKey }: Props) {
  const router = useRouter();
  const search = useSearchParams();

  const [serviceId, setServiceId] = useState<string | null>(services[0]?.id ?? null);
  const [barberId, setBarberId] = useState("any");
  const [date, setDate] = useState<string | null>(null);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [details, setDetails] = useState<Details>({ name: "", email: "", phone: "" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formAlert, setFormAlert] = useState<FormAlert | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [serverNow, setServerNow] = useState(nowIso);
  const [moved, setMoved] = useState(false);

  const [token, setToken] = useState<string | null>(null);
  const [botStatus, setBotStatus] = useState<TurnstileStatus>("loading");
  const [botAttempt, setBotAttempt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const waitingRef = useRef(false);
  const waitTimer = useRef<number | null>(null);
  const submissionId = useRef<string | null>(null);
  const seenStep = useRef(1);
  const previousStep = useRef(1);

  useEffect(() => {
    return () => {
      if (waitTimer.current !== null) window.clearTimeout(waitTimer.current);
    };
  }, []);

  // Everything that depends on today comes from the server's clock.
  const now = new Date(serverNow);
  const bookable = bookableDates(now);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const barbers = service ? (barbersByService[service.id] ?? []) : [];
  const barber = barberId === "any" ? null : (barbers.find((b) => b.id === barberId) ?? null);
  const effectiveBarberId = barber ? barber.id : "any";
  const barberLabel = barber?.name ?? "Any barber";
  const effectiveDate = date && date >= bookable.first && date <= bookable.last ? date : bookable.first;

  // The step is in the URL (?step=2), so the browser's Back button goes one step.
  const requested = Number(search.get("step")) || 1;
  const maxStep = !service ? 1 : !startsAt ? 3 : 4;
  const step = Math.min(Math.max(requested, 1), maxStep);

  useEffect(() => {
    // A link to a step that cannot be reached yet shows the nearest one. Only
    // correct a URL that still says what this render saw: when a handler has
    // just pushed another step, the search params lag one render behind.
    if (requested === step) return;
    const live = Number(new URLSearchParams(window.location.search).get("step")) || 1;
    if (live === requested) window.history.replaceState(null, "", `?step=${step}`);
  }, [requested, step]);

  useEffect(() => {
    // Which step came before, so Back can use the browser history when it can.
    if (seenStep.current !== step) {
      previousStep.current = seenStep.current;
      seenStep.current = step;
    }
  }, [step]);

  useEffect(() => {
    // The browser's own Back and Forward also move focus to the new heading.
    const onPop = () => setMoved(true);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function goTo(next: number) {
    setMoved(true);
    window.history.pushState(null, "", `?step=${next}`);
  }

  function goBack() {
    setMoved(true);
    if (previousStep.current === step - 1) window.history.back();
    else window.history.pushState(null, "", `?step=${step - 1}`);
  }

  function selectService(id: string) {
    if (id === serviceId) return;
    setServiceId(id);
    setBarberId("any");
    setStartsAt(null);
  }

  function selectBarber(id: string) {
    if (id === barberId) return;
    setBarberId(id);
    setStartsAt(null);
  }

  function selectDate(next: string) {
    if (next !== effectiveDate) setStartsAt(null);
    setDate(next);
  }

  function edit(field: keyof Details, value: string) {
    setDetails((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  }

  // A token can be checked once and lasts 5 minutes: after every submit and
  // every failure the widget is rendered again for a fresh one.
  function stopWaiting() {
    if (waitTimer.current !== null) window.clearTimeout(waitTimer.current);
    waitTimer.current = null;
    waitingRef.current = false;
    setWaiting(false);
  }

  function newBotCheck() {
    stopWaiting();
    setToken(null);
    setBotStatus("loading");
    setBotAttempt((n) => n + 1);
  }

  function handleToken(next: string | null) {
    setToken(next);
    if (next && waitingRef.current) {
      stopWaiting();
      void submit(next);
    }
  }

  function requestSubmit() {
    if (submitting || waiting) return;
    const errors = validate(details);
    setFormAlert(null);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFocusSignal((n) => n + 1);
      return;
    }
    if (!siteKey || botStatus === "failed" || botStatus === "expired") {
      setFocusSignal((n) => n + 1); // the bot check alert is already on screen
      return;
    }
    if (!token) {
      // Still checking. Book as soon as the check passes.
      waitingRef.current = true;
      setWaiting(true);
      // Give up after 15 seconds: the bot check failed alert has a retry button.
      waitTimer.current = window.setTimeout(() => {
        stopWaiting();
        setBotStatus("failed");
        setFocusSignal((n) => n + 1);
      }, BOT_WAIT_MS);
      return;
    }
    void submit(token);
  }

  async function submit(turnstileToken: string) {
    if (!service || !startsAt) return;
    setSubmitting(true);
    submissionId.current ??= crypto.randomUUID();
    let result;
    try {
      result = await submitBooking({
        serviceId: service.id,
        barberId: effectiveBarberId,
        startsAt,
        submissionId: submissionId.current,
        name: details.name,
        email: details.email,
        phone: details.phone,
        turnstileToken,
      });
    } catch {
      result = { ok: false, reason: "error" } as const;
    }

    if (result.ok) {
      // A full page load, not a client navigation: Cloudflare's script stays in
      // memory across a client navigation, and the private confirmation page
      // must load no third-party scripts. Stays "Booking…" until the page changes.
      window.location.replace(result.path);
      return;
    }

    setSubmitting(false);
    newBotCheck();
    switch (result.reason) {
      case "invalid_input":
        setFieldErrors(result.fieldErrors);
        if (Object.keys(result.fieldErrors).length === 0) setFormAlert("error");
        setFocusSignal((n) => n + 1);
        return;
      case "slot_taken": {
        const start = new Date(startsAt);
        setNotice({
          kind: "slot_taken",
          barberName: barber?.name ?? null,
          day: formatDayHeadingAt(start),
          time: formatTime(start),
        });
        break;
      }
      case "time_not_offered":
        setNotice({ kind: "time_not_offered" });
        break;
      case "unavailable":
        setNotice({ kind: "unavailable" });
        router.refresh(); // fresh services and barbers
        setStartsAt(null);
        goTo(result.what === "service" ? 1 : 2);
        return;
      case "bot_check_failed":
        setFormAlert("bot_check");
        setFocusSignal((n) => n + 1);
        return;
      case "rate_limited":
        setFormAlert("rate_limited");
        setFocusSignal((n) => n + 1);
        return;
      case "error":
        setFormAlert("error");
        setFocusSignal((n) => n + 1);
        return;
    }
    // Slot taken or time not offered: back to the times, with fresh ones.
    setStartsAt(null);
    setRefreshKey((n) => n + 1);
    goTo(3);
  }

  // ---- what the screens show ------------------------------------------------

  const start = startsAt ? new Date(startsAt) : null;
  const end = start && service ? new Date(start.getTime() + service.durationMinutes * 60_000) : null;
  const priceText = service ? formatPrice(service.priceCents) : "";

  const rows: SummaryRow[] = [];
  if (service) {
    rows.push({
      key: "service",
      label: "Service",
      value: `${service.name} · ${service.durationMinutes} min · ${priceText}`,
    });
    if (step >= 3) rows.push({ key: "barber", label: "Barber", value: barberLabel });
    if (step >= 3 && start && end) rows.push({ key: "when", label: "When", value: formatWhen(start, end) });
  }

  const frame = {
    focusHeading: moved,
    rows,
    onChangeRow: (key: SummaryKey) => goTo(STEP_OF_ROW[key]),
  };

  const noticeAlert = notice ? <NoticeAlert notice={notice} /> : null;

  if (step === 1 || !service) {
    return (
      <StepService
        frame={{ ...frame, notice: noticeAlert }}
        services={services}
        serviceId={service?.id ?? null}
        onSelect={selectService}
        onContinue={() => {
          setNotice(null);
          goTo(2);
        }}
      />
    );
  }

  if (step === 2) {
    return (
      <StepBarber
        frame={{ ...frame, notice: noticeAlert, onBack: goBack }}
        service={service}
        barbers={barbers}
        barberId={effectiveBarberId}
        onSelect={selectBarber}
        onContinue={() => {
          setNotice(null);
          goTo(3);
        }}
        onChangeService={() => goTo(1)}
        priceText={priceText}
      />
    );
  }

  if (step === 3) {
    return (
      <StepTime
        frame={{ ...frame, notice: noticeAlert, onBack: goBack }}
        service={service}
        barberId={effectiveBarberId}
        barberLabel={barberLabel}
        date={effectiveDate}
        onDate={selectDate}
        startsAt={startsAt}
        onStartsAt={setStartsAt}
        serverNow={serverNow}
        onServerNow={setServerNow}
        refreshKey={refreshKey}
        onContinue={() => {
          setNotice(null);
          goTo(4);
        }}
        onChangeBarber={() => goTo(2)}
        priceText={priceText}
      />
    );
  }

  const botBroken = !siteKey || botStatus === "failed" || botStatus === "expired";
  let alert: ReactNode = null;
  if (botBroken || formAlert === "bot_check") {
    alert = (
      <Alert
        tone="danger"
        role="alert"
        title={siteKey ? "The bot check did not work" : "The bot check is not set up"}
        actions={
          siteKey ? (
            <Button variant="secondary" onClick={newBotCheck}>
              Try the bot check again
            </Button>
          ) : undefined
        }
      >
        {siteKey
          ? "It may have expired or not loaded. Try again."
          : `Booking is not available right now. Please call the shop at ${SHOP.phone}.`}
      </Alert>
    );
  } else if (formAlert === "rate_limited") {
    alert = (
      <Alert tone="danger" role="alert" title="Too many attempts">
        Please wait a minute, then press Book appointment again.
      </Alert>
    );
  } else if (formAlert === "error") {
    alert = (
      <Alert tone="danger" role="alert" title="Something went wrong on our side">
        Your booking was not made. Try again, or call the shop at {SHOP.phone}.
      </Alert>
    );
  }

  return (
    <StepDetails
      frame={{ ...frame, onBack: goBack }}
      details={details}
      onEdit={edit}
      fieldErrors={fieldErrors}
      formAlert={alert}
      focusSignal={focusSignal}
      submitting={submitting || waiting}
      onSubmit={requestSubmit}
      botSlot={<Turnstile siteKey={siteKey} attempt={botAttempt} onToken={handleToken} onStatus={setBotStatus} />}
    />
  );
}

function NoticeAlert({ notice }: { notice: Notice }) {
  switch (notice.kind) {
    case "slot_taken":
      return (
        <Alert tone="warning" title="That time was just taken">
          {notice.barberName ?? "No barber"} {notice.barberName ? "is no longer free" : "is free"} at{" "}
          {notice.time} on {notice.day}. Pick another time. Your details are saved, and the bot check
          runs again when you book.
        </Alert>
      );
    case "time_not_offered":
      return (
        <Alert tone="warning" title="That time is no longer offered">
          The shop&apos;s times changed. Pick another time. Your details are saved.
        </Alert>
      );
    case "unavailable":
      return (
        <Alert tone="warning" title="That service or barber is no longer available">
          Pick again. Your details are saved.
        </Alert>
      );
  }
}
