import { SHOP } from "@/lib/shop";

// Shop name only: no navigation (docs/brand.md). Not a heading, because each
// page has its own h1.
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto w-full max-w-xl px-4 py-4 lg:max-w-5xl lg:px-8">
        <p className="font-display text-[22px] font-semibold leading-7">{SHOP.name}</p>
      </div>
    </header>
  );
}
