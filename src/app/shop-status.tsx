import { connection } from "next/server";
import { CheckCircleIcon, ClockIcon } from "@/components/ui/icons";
import { shopStatus } from "@/lib/shop-hours";

// The skeleton and the answer share this box, so nothing moves when it arrives.
const box = "flex min-h-12 items-center gap-2 rounded-control border-2 px-2 py-1 lg:px-3";

export async function ShopStatus() {
  // Worked out on each request, never prerendered.
  await connection();
  const { open, lead, rest } = shopStatus(new Date());
  const Icon = open ? CheckCircleIcon : ClockIcon;

  return (
    <div
      role="status"
      className={`${box} ${open ? "border-pine bg-pine-soft" : "border-line-strong bg-sand"}`}
    >
      <Icon className="size-5 shrink-0" />
      <p className="text-sm leading-[22px] lg:text-base lg:leading-6">
        <strong className="font-semibold">{lead}</strong>
        {rest}
      </p>
    </div>
  );
}

export function ShopStatusSkeleton() {
  return (
    <div className={`${box} border-line bg-sand`}>
      <span aria-hidden="true" className="size-5 shrink-0 rounded-full bg-surface" />
      <span aria-hidden="true" className="h-3 w-36 rounded-full bg-surface" />
      <span className="sr-only">Checking opening hours</span>
    </div>
  );
}
