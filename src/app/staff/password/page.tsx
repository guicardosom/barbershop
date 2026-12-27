import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/auth/require";
import { Loading } from "../_components/staff-parts";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = {
  title: "Change password",
  robots: { index: false, follow: false },
};

export default function PasswordPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Password />
    </Suspense>
  );
}

async function Password() {
  await requireStaff();
  return <PasswordForm />;
}
