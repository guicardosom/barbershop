import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1>Barbershop booking</h1>
      <p className="text-lg text-muted">The app is running.</p>
      <Link href="/book" className={buttonClass("primary", "mt-2 max-w-xs")}>
        Book an appointment
      </Link>
    </div>
  );
}
