"use server";

// The owner's actions (F10). Like actions.ts: each checks who is asking itself,
// and the function it calls validates the input with Zod and checks the role.

import { requireOwner } from "@/auth/require";
import type { Staff } from "@/auth/staff";
import type { StaffDeps } from "@/booking/time-off";
import { logError } from "@/lib/log-error";
import {
  createBarber,
  renameBarber,
  setBarberActive,
  setBarberHours,
  setBarberServices,
} from "@/owner/barbers";
import { anonymizeCustomer, findCustomer } from "@/owner/customers";
import { createService, setServiceActive, updateService } from "@/owner/services";
import { staffDeps } from "./staff-deps";

type Failed = { ok: false; reason: "error" };

async function asOwner<T>(
  what: string,
  run: (input: unknown, staff: Staff, deps: StaffDeps) => Promise<T>,
  input: unknown,
): Promise<T | Failed> {
  // Outside the try: its redirect is thrown, and must reach Next.
  const staff = await requireOwner();
  try {
    return await run(input, staff, staffDeps());
  } catch (error) {
    logError(what, error);
    return { ok: false, reason: "error" };
  }
}

export async function createServiceAction(input: unknown) {
  return asOwner("createServiceAction", createService, input);
}

export async function updateServiceAction(input: unknown) {
  return asOwner("updateServiceAction", updateService, input);
}

export async function setServiceActiveAction(input: unknown) {
  return asOwner("setServiceActiveAction", setServiceActive, input);
}

export async function createBarberAction(input: unknown) {
  return asOwner("createBarberAction", createBarber, input);
}

export async function renameBarberAction(input: unknown) {
  return asOwner("renameBarberAction", renameBarber, input);
}

export async function setBarberActiveAction(input: unknown) {
  return asOwner("setBarberActiveAction", setBarberActive, input);
}

export async function setBarberServicesAction(input: unknown) {
  return asOwner("setBarberServicesAction", setBarberServices, input);
}

export async function setBarberHoursAction(input: unknown) {
  return asOwner("setBarberHoursAction", setBarberHours, input);
}

export async function findCustomerAction(input: unknown) {
  return asOwner("findCustomerAction", findCustomer, input);
}

export async function anonymizeCustomerAction(input: unknown) {
  return asOwner("anonymizeCustomerAction", anonymizeCustomer, input);
}
