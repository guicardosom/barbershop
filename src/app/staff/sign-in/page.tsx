import type { Metadata } from "next";
import { SHOP } from "@/lib/shop";
import { Screen, Title } from "../_components/staff-parts";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Staff sign-in",
  robots: { index: false, follow: false },
};

export default function SignInPage() {
  return (
    <Screen>
      <Title eyebrow="Shop staff" intro={`For ${SHOP.name} staff only.`}>
        Staff sign-in
      </Title>
      <SignInForm />
    </Screen>
  );
}
