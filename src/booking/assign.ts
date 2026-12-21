// "Any barber" (F3): the order in which barbers are tried. createBooking takes
// the first one in this order that is free once its row is locked, so the
// result is "the free barber with the fewest appointments that day".

export type BarberLoad = {
  id: string;
  name: string;
  /** Non-cancelled appointments on the shop-local day of the booking. */
  appointmentsThatDay: number;
};

const byName = new Intl.Collator("en", { sensitivity: "base" });

/** Fewest appointments first, ties by name, then by id so the order is fixed. */
export function rankBarbers(barbers: BarberLoad[]): string[] {
  return [...barbers]
    .sort(
      (a, b) =>
        a.appointmentsThatDay - b.appointmentsThatDay ||
        byName.compare(a.name, b.name) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .map((b) => b.id);
}
