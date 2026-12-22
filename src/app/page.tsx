import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { SHOP } from "@/lib/shop";
import { openingHourRows } from "@/lib/shop-hours";
import { ShopStatus, ShopStatusSkeleton } from "./shop-status";
import { Shopfront } from "./shopfront";

export const metadata: Metadata = { title: SHOP.name };

// One row of the "Visit us" card: title above the detail, side by side on desktop.
const row =
  "flex min-h-[68px] flex-col justify-center py-2 lg:min-h-14 lg:flex-row lg:items-center lg:justify-between lg:gap-4";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-6 lg:grid lg:max-w-[1132px] lg:grid-cols-[1fr_520px] lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:gap-y-5 lg:py-12">
        <div className="flex flex-col gap-3 text-center lg:w-full lg:max-w-[440px] lg:gap-5">
          <p className="text-sm font-semibold leading-5 text-copper lg:text-base lg:leading-6">
            Neighbourhood barbershop · Toronto
          </p>
          <h1 className="text-[30px] leading-9 lg:text-[40px] lg:leading-[46px] xl:text-[44px] xl:leading-[50px]">
            A good haircut,
            <br /> booked in a minute.
          </h1>
          <p className="text-[15px] text-muted lg:text-xl lg:leading-[30px]">
            Choose a service, a barber and a time.
          </p>
          {/* The column above is as wide as the drawing, so the two share a centre. */}
          <div className="flex flex-col gap-3 lg:items-center lg:gap-5">
            <Link href="/book" className={buttonClass("primary", "mt-2 lg:max-w-xs")}>
              Book an appointment
            </Link>
            <p className="text-sm leading-5 text-muted">
              No account needed. You pay in the shop.
            </p>
          </div>
        </div>

        <section
          aria-labelledby="visit"
          className="mt-6 flex flex-col gap-4 rounded-card border border-line bg-surface p-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:gap-5 lg:self-start lg:p-8"
        >
          <h2 id="visit" className="text-2xl leading-[30px] lg:text-[32px] lg:leading-[38px]">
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

        <Shopfront className="w-full max-w-[480px] self-center lg:col-start-1 lg:row-start-2 lg:max-w-[440px] lg:self-start" />
      </div>

      <footer className="mt-auto border-t border-line">
        <p className="mx-auto w-full max-w-[1132px] px-4 py-6 text-sm leading-5 text-muted">
          {SHOP.name} is a demo for an online booking system. The shop is not real.
        </p>
      </footer>
    </div>
  );
}
