// The owner's barber buttons (docs/design/14-day-owner, 16-time-off-add). The
// chosen one is marked with a tick and words for screen readers, not colour alone.
import { CheckIcon } from "@/components/ui/icons";

export type PickerBarber = { id: string; name: string };

const box =
  "flex min-h-12 items-center justify-center gap-2 rounded-control border-2 px-2 font-semibold";
const chosen = "border-pine bg-pine text-white";
const other = "border-line-strong bg-surface";

/** As links: each barber is a page of its own. */
export function BarberLinks({
  barbers,
  current,
  href,
}: {
  barbers: PickerBarber[];
  current: string;
  href: (barberId: string) => string;
}) {
  return (
    <nav aria-label="Barber">
      <p aria-hidden="true" className="font-semibold">
        Barber
      </p>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {barbers.map((barber) => (
          <li key={barber.id}>
            <a
              href={href(barber.id)}
              aria-current={barber.id === current ? "page" : undefined}
              className={`${box} ${barber.id === current ? chosen : other}`}
            >
              {barber.id === current ? <CheckIcon className="size-5 shrink-0" /> : null}
              {barber.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** As radio buttons, for a form. */
export function BarberRadios({
  barbers,
  current,
  onSelect,
}: {
  barbers: PickerBarber[];
  current: string;
  onSelect: (barberId: string) => void;
}) {
  return (
    <fieldset>
      <legend className="font-semibold">Barber</legend>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {barbers.map((barber) => (
          <label
            key={barber.id}
            className={`${box} cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pine ${
              barber.id === current ? chosen : other
            }`}
          >
            <input
              type="radio"
              name="barberId"
              value={barber.id}
              checked={barber.id === current}
              onChange={() => onSelect(barber.id)}
              className="sr-only"
            />
            {barber.id === current ? <CheckIcon className="size-5 shrink-0" /> : null}
            {barber.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
