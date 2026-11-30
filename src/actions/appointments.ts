"use server";
import { revalidatePath } from "next/cache";
import { authed, type ActionResult } from "@/actions/_shared";
import "@/server/bootstrap";
import { appointmentIdSchema, appointmentOutcomeSchema, appointmentTypeSchema, bookingSettingsSchema, deleteAppointmentTypeSchema, updateAppointmentTypeSchema } from "@/lib/validations";
import { mailBookingCancelled } from "@/server/booking-mail";
import { requireBusiness } from "@/server/context";
import * as booking from "@/services/booking.service";

const touch = () => {
  revalidatePath("/appointments", "layout");
  revalidatePath("/crm", "layout");
};

export async function saveBookingSettingsAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(bookingSettingsSchema, raw, (i, ctx, _u, db) => db.txv((s) => booking.saveSettings(s, ctx, i)));
  if (res.ok) touch();
  return res;
}

export async function createAppointmentTypeAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(appointmentTypeSchema, raw, (i, ctx, _u, db) => db.txv((s) => booking.createType(s, ctx, i)));
  if (res.ok) touch();
  return res;
}

export async function updateAppointmentTypeAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(updateAppointmentTypeSchema, raw, (i, ctx, _u, db) => db.txv((s) => booking.updateType(s, ctx, i.typeId, i)));
  if (res.ok) touch();
  return res;
}

export async function deleteAppointmentTypeAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(deleteAppointmentTypeSchema, raw, (i, ctx, _u, db) => db.txv((s) => booking.deleteType(s, ctx, i.typeId)));
  if (res.ok) touch();
  return res;
}

export async function cancelAppointmentAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(appointmentIdSchema, raw, async (i, ctx, _u, db) => {
    const result = await db.tx((s) => {
      const appointment = booking.cancelByOwner(s, ctx, i.appointmentId);
      return { appointment, type: s.appointmentTypes.find((t) => t.id === appointment.typeId)!, business: requireBusiness(s, ctx) };
    });
    await mailBookingCancelled(result, "owner"); // prévient le visiteur
  });
  if (res.ok) touch();
  return res;
}

export async function setAppointmentOutcomeAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(appointmentOutcomeSchema, raw, (i, ctx, _u, db) => db.txv((s) => booking.setOutcome(s, ctx, i.appointmentId, i.status)));
  if (res.ok) touch();
  return res;
}
