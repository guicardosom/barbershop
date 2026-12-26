// The drawing on the home page: a barber pole, scissors and a comb. Decorative,
// so hidden from screen readers.
export function BarberTools({ className }: { className?: string }) {
  return (
    <div className={`rounded-card bg-sand ${className ?? ""}`}>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 328 116"
        className="block h-auto w-full"
        fill="var(--color-surface)"
        stroke="var(--color-pine)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Barber pole: white tube, diagonal stripes, outline, then the caps. */}
        <clipPath id="pole-tube">
          <rect x="43" y="18" width="27" height="80" rx="10" />
        </clipPath>
        <rect x="43" y="18" width="27" height="80" rx="10" stroke="none" />
        <path
          clipPath="url(#pole-tube)"
          stroke="none"
          fill="var(--color-pine)"
          d="M43 31l27-27v11L43 42zM43 53l27-27v11L43 64zM43 75l27-27v11L43 86zM43 97l27-27v11L43 108z"
        />
        <rect x="43" y="18" width="27" height="80" rx="10" fill="none" />
        <rect x="38" y="9" width="36" height="10" rx="4" />
        <rect x="38" y="97" width="36" height="10" rx="4" />

        {/* Scissors */}
        <path fill="none" strokeWidth="3" d="M139 23l42 58M183 23l-41 58" />
        <circle cx="161" cy="55" r="2.5" fill="var(--color-pine)" />
        <circle cx="136.5" cy="89" r="12" strokeWidth="3" />
        <circle cx="186" cy="89" r="12" strokeWidth="3" />

        {/* Comb */}
        <path d="M236 67v22M245.5 67v22M255 67v22M264.5 67v22M274 67v22M283.5 67v22M292.5 67v22" />
        <rect x="228" y="42" width="72" height="25" rx="6" fill="var(--color-pine-soft)" />
      </svg>
    </div>
  );
}
