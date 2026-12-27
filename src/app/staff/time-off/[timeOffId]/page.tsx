/* eslint-disable @next/next/no-html-link-for-pages -- staff links are full page loads (D-91) */
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/auth/require";
import { describeTimeOff } from "@/booking/display";
import { getTimeOff, previewApproval } from "@/booking/time-off";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { getDb } from "@/db";
import { BackLink, Loading, Screen, Title } from "../../_components/staff-parts";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = {
  title: "Review time off",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/staff/time-off/[timeOffId]">;

export default function ReviewPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Review params={params} />
    </Suspense>
  );
}

async function Review({ params }: Pick<Props, "params">) {
  const staff = await requireOwner();
  const db = getDb();
  const request = await getTimeOff(db, (await params).timeOffId);
  const preview =
    request?.status === "pending" && request.endsAt > new Date()
      ? await previewApproval({ timeOffId: request.id }, staff, { db, now: () => new Date() })
      : null;

  // Withdrawn, decided or over: the link in an email can be old.
  if (!request || !preview?.ok) {
    return (
      <Screen>
        <BackLink href="/staff/time-off/requests">Time off requests</BackLink>
        <Title eyebrow="Owner">Review time off</Title>
        <Alert tone="info" title="Nothing to review">
          This request was withdrawn, already decided, or its dates have passed.
        </Alert>
        <a href="/staff/time-off/requests" className={buttonClass("primary")}>
          See time off requests
        </a>
      </Screen>
    );
  }

  const { from, to, time } = describeTimeOff(request.startsAt, request.endsAt);
  return (
    <ReviewForm
      timeOffId={request.id}
      affected={preview.affected}
      rows={[
        ["Barber", request.barberName],
        ["From", from],
        ["To", to],
        ["Time", time],
        ...(request.note ? [["Note", request.note] as [string, string]] : []),
      ]}
    />
  );
}
