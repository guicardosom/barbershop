// Shapes shared by the booking screens.

export type ServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
};

export type BarberOption = { id: string; name: string };

/** What the customer typed on step 4. Kept while they move between steps. */
export type Details = { name: string; email: string; phone: string };

/** A message above the steps after something sent the customer back. */
export type Notice =
  | { kind: "slot_taken"; barberName: string | null; day: string; time: string }
  | { kind: "time_not_offered" }
  | { kind: "unavailable" };

export const STEP_LABELS = ["Service", "Barber", "Date and time", "Your details"] as const;

export type SummaryKey = "service" | "barber" | "when";
export type SummaryRow = { key: SummaryKey; label: string; value: string };

/** The step each summary row's Change link goes to. */
export const STEP_OF_ROW: Record<SummaryKey, number> = { service: 1, barber: 2, when: 3 };
