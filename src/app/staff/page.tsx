import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/auth/require";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { SignOutButton } from "./sign-out-button";
import { Actions, Facts, Loading, Screen, Title } from "./staff-parts";

export const metadata: Metadata = {
  title: "Staff home",
  robots: { index: false, follow: false },
};

export default function StaffHomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <StaffHome />
    </Suspense>
  );
}

async function StaffHome() {
  const staff = await requireStaff();
  const owner = staff.role === "owner";
  const noAccess = !owner && !staff.barberId;

  return (
    <Screen>
      <Title eyebrow="Shop staff">Staff home</Title>
      {noAccess ? (
        <>
          <Facts rows={[["Signed in as", staff.email]]} />
          <Alert tone="warning" title="No access yet">
            Your login is not linked to a barber. Please speak to the owner.
          </Alert>
        </>
      ) : (
        <Facts
          rows={[
            ["Name", staff.name],
            ["Role", owner ? "Owner" : "Barber"],
          ]}
        />
      )}
      <Actions>
        {owner ? (
          <a href="/staff/accounts" className={buttonClass("primary")}>
            Staff accounts
          </a>
        ) : null}
        <a href="/staff/password" className={buttonClass("secondary")}>
          Change password
        </a>
        <SignOutButton />
      </Actions>
    </Screen>
  );
}
