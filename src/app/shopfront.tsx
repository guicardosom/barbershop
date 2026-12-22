// The drawing of the shop on the home page. Decorative, so hidden from screen readers.
export function Shopfront({ className }: { className?: string }) {
  return (
    <div className={`rounded-card bg-sand ${className ?? ""}`}>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 328 144"
        className="block h-auto w-full"
        fill="var(--color-surface)"
        stroke="var(--color-pine)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M38 42h225v84H38z" />
        {/* Awning: white, soft stripes, then the outline and the scalloped edge. */}
        <path d="M38 20h225l8 23H30z" />
        <path
          stroke="none"
          fill="var(--color-pine-soft)"
          d="M54 21h14v21H54zM82 21h14v21H82zM110 21h14v21h-14zM138 21h14v21h-14zM166 21h14v21h-14zM194 21h14v21h-14zM222 21h14v21h-14z"
        />
        <path fill="none" d="M38 20h225l8 23H30z" />
        <path
          fill="none"
          d="M30 42q7 10 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0"
        />
        <path fill="var(--color-pine-soft)" d="M54 66h99v60H54z" />
        <path d="M103 66v60" />
        <path d="M182 66h48v60h-48z" />
        <circle cx="222" cy="98" r="2" fill="var(--color-pine)" />
        {/* Barber pole */}
        <rect x="270" y="63" width="14" height="63" rx="7" />
        <path
          stroke="none"
          fill="var(--color-pine-soft)"
          d="M271 80l12-12v9l-12 12zM271 98l12-12v9l-12 12zM271 116l12-12v9l-12 12z"
        />
        <path d="M268 63h18M268 126h18M22 126h284" />
      </svg>
    </div>
  );
}
