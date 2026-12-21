import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

// One generic page for every missing URL, including an unknown or malformed
// confirmation token. It must not hint at what exists, so it says nothing
// about bookings. (Not in docs/design: the design has no 404 screen.)
export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-6">
      <h1>Page not found</h1>
      <p>We could not find that page. Check the link, or start a new booking.</p>
      <Link href="/book" className={buttonClass("primary", "mt-2")}>
        Book an appointment
      </Link>
    </div>
  );
}
