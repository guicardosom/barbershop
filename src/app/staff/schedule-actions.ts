"use server";

// The day view and time off actions (F9). Like actions.ts: each checks who is
// asking itself, and the function it calls validates the input with Zod and
// checks whose schedule it is.

import { requireOwner, requireStaff } from "@/auth/require";
import { markVisit, type MarkResult } from "@/booking/mark-visit";
import { reassignBooking, type ReassignResult } from "@/booking/reassign";
import {
  approveTimeOff,
  refuseTimeOff,
  removeTimeOff,
  requestTimeOff,
  type ApproveResult,
  type DecideResult,
  type RequestResult,
} from "@/booking/time-off";
import { addWalkIn, removeWalkIn, type RemoveWalkInResult, type WalkInResult } from "@/booking/walk-in";
import { logError } from "@/lib/log-error";
import { staffDeps } from "./staff-deps";

type Failed = { ok: false; reason: "error" };
const failed: Failed = { ok: false, reason: "error" };

// The guard stays outside the try: its redirect is thrown, and must reach Next.

export async function addWalkInAction(input: unknown): Promise<WalkInResult | Failed> {
  const staff = await requireStaff();
  try {
    return await addWalkIn(input, staff, staffDeps());
  } catch (error) {
    logError("addWalkInAction", error);
    return failed;
  }
}

export async function removeWalkInAction(input: unknown): Promise<RemoveWalkInResult | Failed> {
  const staff = await requireStaff();
  try {
    return await removeWalkIn(input, staff, staffDeps());
  } catch (error) {
    logError("removeWalkInAction", error);
    return failed;
  }
}

export async function markVisitAction(input: unknown): Promise<MarkResult | Failed> {
  const staff = await requireStaff();
  try {
    return await markVisit(input, staff, staffDeps());
  } catch (error) {
    logError("markVisitAction", error);
    return failed;
  }
}

export async function reassignAction(input: unknown): Promise<ReassignResult | Failed> {
  const staff = await requireOwner();
  try {
    return await reassignBooking(input, staff, staffDeps());
  } catch (error) {
    logError("reassignAction", error);
    return failed;
  }
}

export async function requestTimeOffAction(input: unknown): Promise<RequestResult | Failed> {
  const staff = await requireStaff();
  try {
    return await requestTimeOff(input, staff, staffDeps());
  } catch (error) {
    logError("requestTimeOffAction", error);
    return failed;
  }
}

export async function approveTimeOffAction(input: unknown): Promise<ApproveResult | Failed> {
  const staff = await requireOwner();
  try {
    return await approveTimeOff(input, staff, staffDeps());
  } catch (error) {
    logError("approveTimeOffAction", error);
    return failed;
  }
}

export async function refuseTimeOffAction(input: unknown): Promise<DecideResult | Failed> {
  const staff = await requireOwner();
  try {
    return await refuseTimeOff(input, staff, staffDeps());
  } catch (error) {
    logError("refuseTimeOffAction", error);
    return failed;
  }
}

export async function removeTimeOffAction(
  input: unknown,
): Promise<Awaited<ReturnType<typeof removeTimeOff>> | Failed> {
  const staff = await requireStaff();
  try {
    return await removeTimeOff(input, staff, staffDeps());
  } catch (error) {
    logError("removeTimeOffAction", error);
    return failed;
  }
}
