import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { Loading } from "../staff-parts";
import { CustomerScreens } from "./customer-screens";

export const metadata: Metadata = {
  title: "Customers",
  robots: { index: false, follow: false },
};

export default function CustomersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Customers />
    </Suspense>
  );
}

async function Customers() {
  await requireOwner();
  return <CustomerScreens />;
}
