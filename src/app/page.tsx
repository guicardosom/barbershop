import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { SHOP } from "@/lib/shop";
import { openingHourRows } from "@/lib/shop-hours";
import { BarberTools } from "./_home/barber-tools";
import { ShopStatus, ShopStatusSkeleton } from "./_home/shop-status";

export const metadata: Metadata = { title: SHOP.name };

// One row of the "Visit us" card: title above the detail, side by side from 768 px.
const row =
  "flex min-h-[68px] flex-col justify-center py-2 md:min-h-14 md:flex-row md:items-center md:justify-between md:gap-4";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      {/* One column. From 768 px it sits in a 640 px card, like the booking screens. */}
      <div className="mx-auto flex w-full max-w-xl flex-col px-4 py-6 md:mt-10 md:mb-16 md:max-w-160 md:rounded-3xl md:border md:border-line md:bg-surface md:p-10">
        <div className="flex flex-col gap-3 text-center md:gap-4 md:text-left">
          <p className="text-sm font-semibold leading-5 text-copper md:text-base md:leading-6">
            Neighbourhood barbershop · Toronto
          </p>
          <h1 className="text-[30px] leading-9 md:text-[44px] md:leading-[50px]">
            A good haircut,
            <br className="md:hidden" /> booked in a minute.
          </h1>
          <p className="text-[15px] text-muted md:text-lg md:leading-7">
            Choose a service, a barber and a time.
          </p>
        </div>

        <BarberTools className="mt-4" />

        <div className="mt-5 flex flex-col gap-3 text-center md:mt-6 md:gap-2">
          <Link href="/book" className={buttonClass("primary")}>
            Book an appointment
          </Link>
          <p className="text-sm leading-5 text-muted">No account needed. You pay in the shop.</p>
        </div>

        <section
          aria-labelledby="visit"
          className="mt-10 flex flex-col gap-4 rounded-card border border-line bg-surface p-4 md:mt-8 md:bg-cream md:p-6"
        >
          <h2 id="visit" className="text-2xl leading-[30px] md:text-[28px] md:leading-[34px]">
            Visit us
          </h2>
          <Suspense fallback={<ShopStatusSkeleton />}>
            <ShopStatus />
          </Suspense>
          <div>
            <h3 className="text-sm font-semibold leading-5 text-muted">
              Opening hours, address and phone
            </h3>
            <ul className="divide-y divide-line">
              {openingHourRows().map(({ label, ranges }) => (
                <li key={label} className={row}>
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted">
                    {ranges.length === 0
                      ? "Closed"
                      : ranges.map((range, i) => (
                          // A line may break between the two ranges, never inside one.
                          <span key={range}>
                            {i > 0 && ", "}
                            <span className="whitespace-nowrap">{range}</span>
                          </span>
                        ))}
                  </span>
                </li>
              ))}
              <li className={row}>
                <span className="font-semibold">Address</span>
                <span className="text-muted">{SHOP.address}</span>
              </li>
              <li>
                <a href={`tel:+1${SHOP.phone.replace(/\D/g, "")}`} className={`group ${row}`}>
                  <span className="font-semibold">Phone</span>
                  <span className="font-semibold text-pine underline underline-offset-4 group-hover:decoration-2">
                    {SHOP.phone}
                  </span>
                </a>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <footer className="mt-auto border-t border-line">
        <p className="mx-auto w-full max-w-160 px-4 py-6 text-sm leading-5 text-muted md:px-0">
          {SHOP.name} is a demo for an online booking system. The shop is not real.
        </p>
      </footer>
    </div>
  );
}
