"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { SHOP } from "@/lib/shop";

// Shop name only: no navigation (docs/brand.md). Not a heading, because each
// page has its own h1.
function Bar({ home = false }: { home?: boolean }) {
  return (
    <header className="border-b border-line bg-surface">
      <div
        className={home ? "mx-auto w-full max-w-[1132px] px-4 py-4 lg:py-[18px]" : "px-4 py-4 md:px-10"}
      >
        <p className="font-display text-[22px] font-semibold leading-7">{SHOP.name}</p>
      </div>
    </header>
  );
}

function PathBar() {
  return <Bar home={usePathname() === "/"} />;
}

// On the home page the name lines up with the 1100 px content below it. The
// Suspense boundary is for routes with a token in the path, where the path is
// not known when the page is prerendered.
export function SiteHeader() {
  return (
    <Suspense fallback={<Bar />}>
      <PathBar />
    </Suspense>
  );
}
