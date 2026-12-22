import Link from "next/link";
import { SHOP } from "@/lib/shop";

// The same on every page: the shop name, which leads home, and a striped band.
// There is no other navigation (docs/brand.md). The name is not a heading,
// because each page has its own h1. It lines up with the home page's 1100 px
// content.
export function SiteHeader() {
  return (
    <header className="border-b border-line-dark bg-surface">
      <div className="mx-auto w-full max-w-[1132px] px-4 py-2 lg:py-2.5">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center font-display text-[22px] font-semibold leading-7"
        >
          {SHOP.name}
        </Link>
      </div>
      <div
        aria-hidden="true"
        className="h-3 border-t border-line-dark bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--color-pine)_24%,var(--color-surface))_0_12px,var(--color-surface)_12px_24px)]"
      />
    </header>
  );
}
