import { randomBytes } from "node:crypto";
import { computeSlots, defaultSettings, validateWeekly, DURATIONS } from "@/lib/booking/slots";
import { isValidTimezone } from "@/lib/booking/time";
import { normalizeEmail, slugify, stripHtml } from "@/lib/utils/text";
import { isoNow, requireBusiness, type Ctx } from "@/server/context";
import type { DbState } from "@/server/db/store";
import { conflict, invalidState, notFound, validation } from "@/server/errors";
import { newId } from "@/server/ids";
import { upsertLead } from "@/services/lead.service";
import type { Appointment, AppointmentLocation, AppointmentStatus, AppointmentType, Business, BookingSettings, WeeklyHours } from "@/types/domain";

/**
 * Module de rendez-vous : l'entrepreneur définit ses types de rendez-vous et ses disponibilités ; les prospects réservent un créneau
 * sur une page publique. Les créneaux sont calculés (jamais stockés) à partir des horaires, des jours bloqués et des rendez-vous existants.
 */
const MAX_TYPES = 10;
const MAX_FUTURE_PER_GUEST = 3;
export const LOCATION_LABELS: Record<AppointmentLocation, string> = { video: "Visioconférence", phone: "Appel téléphonique", in_person: "Sur place", whatsapp: "WhatsApp" };

// ---- Disponibilités --------------------------------------------------------------------------------------------

/** Disponibilités enregistrées, ou valeurs par défaut tant que rien n'a été enregistré. */
export function settingsOf(s: Readonly<DbState>, businessId: string, now: Date): BookingSettings {
  return s.bookingSettings.find((x) => x.businessId === businessId) ?? defaultSettings(businessId, now);
}

export interface SettingsInput { timezone: string; weekly: WeeklyHours; blockedDates: string[]; minNoticeHours: number; horizonDays: number }

export function saveSettings(s: DbState, ctx: Ctx, input: SettingsInput): BookingSettings {
  const business = requireBusiness(s, ctx);
  if (!isValidTimezone(input.timezone)) throw validation("Fuseau horaire inconnu.", { timezone: "Fuseau inconnu." });
  const problem = validateWeekly(input.weekly);
  if (problem) throw validation(problem, { weekly: problem });
  if (!Number.isInteger(input.minNoticeHours) || input.minNoticeHours < 0 || input.minNoticeHours > 720) throw validation("Délai de prévenance : entre 0 et 720 heures.", { minNoticeHours: "Entre 0 et 720 heures." });
  if (!Number.isInteger(input.horizonDays) || input.horizonDays < 1 || input.horizonDays > 180) throw validation("Réservation possible jusqu'à 1 à 180 jours à l'avance.", { horizonDays: "Entre 1 et 180 jours." });
  const blockedDates = [...new Set(input.blockedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))))].sort().slice(0, 400);
  const next: BookingSettings = { businessId: business.id, timezone: input.timezone, weekly: input.weekly, blockedDates, minNoticeHours: input.minNoticeHours, horizonDays: input.horizonDays, updatedAt: isoNow(ctx) };
  const i = s.bookingSettings.findIndex((x) => x.businessId === business.id);
  if (i >= 0) s.bookingSettings[i] = next; else s.bookingSettings.push(next);
  return next;
}

// ---- Types de rendez-vous --------------------------------------------------------------------------------------

export interface TypeInput { name: string; description: string; durationMin: number; location: AppointmentLocation; locationDetail: string; active: boolean }

function checkType(input: TypeInput): TypeInput {
  const name = stripHtml(input.name).trim();
  if (!name) throw validation("Le nom est obligatoire.", { name: "Obligatoire." });
  if (!(DURATIONS as readonly number[]).includes(input.durationMin)) throw validation("Durée invalide.", { durationMin: "Durée invalide." });
  const locationDetail = stripHtml(input.locationDetail).trim();
  if ((input.location === "video" || input.location === "in_person") && !locationDetail) throw validation(input.location === "video" ? "Indiquez le lien de visioconférence." : "Indiquez l'adresse.", { locationDetail: input.location === "video" ? "Lien obligatoire." : "Adresse obligatoire." });
  if (input.location === "video" && !/^https?:\/\/\S+$/i.test(locationDetail)) throw validation("Le lien doit commencer par http:// ou https://.", { locationDetail: "Lien invalide." });
  return { name: name.slice(0, 80), description: stripHtml(input.description).trim().slice(0, 500), durationMin: input.durationMin, location: input.location, locationDetail: locationDetail.slice(0, 300), active: input.active };
}

function uniqueTypeSlug(s: Readonly<DbState>, businessId: string, name: string, exceptId?: string): string {
  const root = slugify(name) || "rendez-vous";
  const taken = new Set(s.appointmentTypes.filter((t) => t.businessId === businessId && t.id !== exceptId).map((t) => t.slug));
  let slug = root;
  for (let n = 2; taken.has(slug); n++) slug = `${root}-${n}`;
  return slug;
}

export function listTypes(s: Readonly<DbState>, ctx: Ctx): AppointmentType[] {
  const business = requireBusiness(s, ctx);
  return s.appointmentTypes.filter((t) => t.businessId === business.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function createType(s: DbState, ctx: Ctx, input: TypeInput): AppointmentType {
  const business = requireBusiness(s, ctx);
  if (s.appointmentTypes.filter((t) => t.businessId === business.id).length >= MAX_TYPES) throw validation(`${MAX_TYPES} types de rendez-vous au maximum.`);
  const v = checkType(input);
  const at = isoNow(ctx);
  const type: AppointmentType = { id: newId(), businessId: business.id, ...v, slug: uniqueTypeSlug(s, business.id, v.name), createdAt: at, updatedAt: at };
  s.appointmentTypes.push(type);
  return type;
}

function ownType(s: Readonly<DbState>, ctx: Ctx, typeId: string): AppointmentType {
  const business = requireBusiness(s, ctx);
  const t = s.appointmentTypes.find((x) => x.id === typeId && x.businessId === business.id);
  if (!t) throw notFound("Type de rendez-vous introuvable.");
  return t;
}

/** Le lien public (slug) ne change pas à la modification : un lien déjà partagé continue de fonctionner. */
export function updateType(s: DbState, ctx: Ctx, typeId: string, input: TypeInput): AppointmentType {
  const t = ownType(s, ctx, typeId);
  Object.assign(t, checkType(input), { updatedAt: isoNow(ctx) });
  return t;
}

/** Supprimer est refusé tant que des rendez-vous à venir existent : on désactive le type (il n'est plus proposé) ou on annule d'abord. */
export function deleteType(s: DbState, ctx: Ctx, typeId: string): void {
  const t = ownType(s, ctx, typeId);
  const upcoming = s.appointments.some((a) => a.typeId === t.id && a.status === "confirmed" && a.endsAt >= isoNow(ctx));
  if (upcoming) throw invalidState("Des rendez-vous à venir utilisent ce type. Désactivez-le, ou annulez d'abord ces rendez-vous.");
  s.appointments = s.appointments.filter((a) => a.typeId !== t.id);
  s.appointmentTypes = s.appointmentTypes.filter((x) => x.id !== t.id);
}

// ---- Rendez-vous (côté entrepreneur) -----------------------------------------------------------------------------

export type AppointmentView = "upcoming" | "past" | "cancelled";

export interface AppointmentRow {
  id: string;
  typeName: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  guestNote: string;
  leadId: string | null;
  location: AppointmentLocation;
  locationDetail: string;
  /** Terminé sans avoir été traité (ni « tenu », ni « absent ») : à renseigner. */
  needsOutcome: boolean;
}

export interface AppointmentsOverview {
  upcoming: AppointmentRow[];
  past: AppointmentRow[];
  cancelled: AppointmentRow[];
  timezone: string;
}

export function listAppointments(s: Readonly<DbState>, ctx: Ctx): AppointmentsOverview {
  const business = requireBusiness(s, ctx);
  const now = isoNow(ctx);
  const rows = s.appointments.filter((a) => a.businessId === business.id).map((a): AppointmentRow => {
    const t = s.appointmentTypes.find((x) => x.id === a.typeId);
    return { id: a.id, typeName: t?.name ?? "Rendez-vous", startsAt: a.startsAt, endsAt: a.endsAt, status: a.status, guestName: a.guestName, guestEmail: a.guestEmail, guestPhone: a.guestPhone, guestNote: a.guestNote, leadId: a.leadId, location: t?.location ?? "video", locationDetail: t?.locationDetail ?? "", needsOutcome: a.status === "confirmed" && a.endsAt < now };
  });
  return {
    upcoming: rows.filter((r) => r.status === "confirmed" && r.endsAt >= now).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    past: rows.filter((r) => r.status !== "cancelled" && !(r.status === "confirmed" && r.endsAt >= now)).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    cancelled: rows.filter((r) => r.status === "cancelled").sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    timezone: settingsOf(s, business.id, ctx.now).timezone,
  };
}

function ownAppointment(s: Readonly<DbState>, ctx: Ctx, id: string): Appointment {
  const business = requireBusiness(s, ctx);
  const a = s.appointments.find((x) => x.id === id && x.businessId === business.id);
  if (!a) throw notFound("Rendez-vous introuvable.");
  return a;
}

/** Issue d'un rendez-vous passé : tenu ou prospect absent. Un rendez-vous tenu compte comme une interaction avec le prospect. */
export function setOutcome(s: DbState, ctx: Ctx, id: string, status: "completed" | "no_show"): Appointment {
  const a = ownAppointment(s, ctx, id);
  if (a.status === "cancelled") throw invalidState("Ce rendez-vous est annulé.");
  if (a.startsAt > isoNow(ctx)) throw invalidState("Ce rendez-vous n'a pas encore eu lieu.");
  a.status = status;
  a.updatedAt = isoNow(ctx);
  const lead = a.leadId ? s.leads.find((l) => l.id === a.leadId) : undefined;
  if (lead && status === "completed") { lead.lastInteractionAt = a.updatedAt; lead.updatedAt = a.updatedAt; }
  return a;
}

export function cancelByOwner(s: DbState, ctx: Ctx, id: string): Appointment {
  const a = ownAppointment(s, ctx, id);
  if (a.status !== "confirmed") throw invalidState("Ce rendez-vous ne peut plus être annulé.");
  a.status = "cancelled";
  a.cancelledAt = isoNow(ctx);
  a.cancelledBy = "owner";
  a.updatedAt = a.cancelledAt;
  return a;
}

// ---- Réservation publique -----------------------------------------------------------------------------------------

export interface PublicType { slug: string; name: string; description: string; durationMin: number; location: AppointmentLocation }
export interface PublicBusiness { name: string; slug: string; logoUrl: string | null; description: string }

function activeBusiness(s: Readonly<DbState>): Business | null {
  const b = s.businesses[0];
  return b && b.status === "active" ? b : null;
}

const toPublicType = (t: AppointmentType): PublicType => ({ slug: t.slug, name: t.name, description: t.description, durationMin: t.durationMin, location: t.location });

/** Page d'un espace : ses types de rendez-vous actifs. `null` si l'espace n'existe pas, est suspendu, ou ne propose rien. */
export function publicBookingPage(s: Readonly<DbState>): { business: PublicBusiness; types: PublicType[] } | null {
  const b = activeBusiness(s);
  if (!b) return null;
  const types = s.appointmentTypes.filter((t) => t.businessId === b.id && t.active).sort((a, c) => a.createdAt.localeCompare(c.createdAt)).map(toPublicType);
  if (!types.length) return null;
  return { business: { name: b.name, slug: b.slug, logoUrl: b.logoUrl, description: b.description }, types };
}

function activeType(s: Readonly<DbState>, b: Business, typeSlug: string): AppointmentType | null {
  return s.appointmentTypes.find((t) => t.businessId === b.id && t.slug === typeSlug && t.active) ?? null;
}

const busyOf = (s: Readonly<DbState>, businessId: string) => s.appointments.filter((a) => a.businessId === businessId && a.status !== "cancelled").map((a) => ({ start: new Date(a.startsAt), end: new Date(a.endsAt) }));

export interface PublicAvailability { business: PublicBusiness; type: PublicType; timezone: string; slots: string[]; minNoticeHours: number }

/** Créneaux libres d'un type de rendez-vous. `null` si le type n'est pas (ou plus) proposé. */
export function publicAvailability(s: Readonly<DbState>, typeSlug: string, now: Date): PublicAvailability | null {
  const b = activeBusiness(s);
  const t = b && activeType(s, b, typeSlug);
  if (!b || !t) return null;
  const settings = settingsOf(s, b.id, now);
  return { business: { name: b.name, slug: b.slug, logoUrl: b.logoUrl, description: b.description }, type: toPublicType(t), timezone: settings.timezone, slots: computeSlots(settings, t.durationMin, busyOf(s, b.id), now), minNoticeHours: settings.minNoticeHours };
}

export interface BookingInput { startsAt: string; name: string; email: string; phone?: string; note?: string; timezone: string }

export interface BookingResult { appointment: Appointment; type: AppointmentType; business: Business }

export function bookAppointment(s: DbState, typeSlug: string, input: BookingInput, now: Date): BookingResult {
  const b = activeBusiness(s);
  const t = b && activeType(s, b, typeSlug);
  if (!b || !t) throw notFound("Ce type de rendez-vous n'est plus proposé.");
  const name = stripHtml(input.name).trim();
  const email = normalizeEmail(input.email);
  const errors: Record<string, string> = {};
  if (!name) errors.name = "Votre nom est obligatoire.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Adresse email invalide.";
  if (!isValidTimezone(input.timezone)) errors.timezone = "Fuseau horaire invalide.";
  if (Object.keys(errors).length) throw validation("Certains champs sont invalides.", errors);

  const start = new Date(input.startsAt);
  if (Number.isNaN(start.getTime())) throw validation("Créneau invalide.", { startsAt: "Créneau invalide." });
  // Le créneau demandé est revérifié contre les disponibilités ACTUELLES : jamais de confiance dans ce que le navigateur affichait.
  const settings = settingsOf(s, b.id, now);
  if (!computeSlots(settings, t.durationMin, busyOf(s, b.id), now).includes(start.toISOString())) throw conflict("Ce créneau n'est plus disponible. Choisissez-en un autre.", { startsAt: "Créneau indisponible." });
  const nowIso = now.toISOString();
  if (s.appointments.filter((a) => a.businessId === b.id && a.guestEmail === email && a.status === "confirmed" && a.endsAt >= nowIso).length >= MAX_FUTURE_PER_GUEST) throw validation(`Vous avez déjà ${MAX_FUTURE_PER_GUEST} rendez-vous à venir. Annulez-en un avant d'en réserver un autre.`);

  const [first = "", ...rest] = name.split(/\s+/);
  const { lead } = upsertLead(s, b, { firstName: first, lastName: rest.join(" "), email, phone: input.phone ?? "" }, now);
  if (lead.status === "new") lead.status = "to_contact"; // quelqu'un qui réserve est à contacter, pas « nouveau »
  const appointment: Appointment = {
    id: newId(), businessId: b.id, typeId: t.id, leadId: lead.id,
    startsAt: start.toISOString(), endsAt: new Date(start.getTime() + t.durationMin * 60_000).toISOString(), status: "confirmed",
    guestName: name.slice(0, 100), guestEmail: email, guestPhone: stripHtml(input.phone ?? "").trim().slice(0, 30), guestNote: stripHtml(input.note ?? "").trim().slice(0, 500), guestTimezone: input.timezone,
    cancelToken: randomBytes(24).toString("base64url"), cancelledAt: null, cancelledBy: null, createdAt: nowIso, updatedAt: nowIso,
  };
  s.appointments.push(appointment);
  return { appointment, type: t, business: b };
}

// ---- Lien du visiteur (consultation et annulation) ----------------------------------------------------------------------

export interface GuestAppointmentView {
  token: string;
  status: AppointmentStatus;
  typeName: string;
  durationMin: number;
  startsAt: string;
  endsAt: string;
  guestName: string;
  guestTimezone: string;
  businessName: string;
  businessSlug: string;
  location: AppointmentLocation;
  /** Lien, numéro ou adresse : communiqué seulement tant que le rendez-vous est confirmé. */
  locationDetail: string | null;
  canCancel: boolean;
}

export function guestAppointment(s: Readonly<DbState>, token: string, now: Date): GuestAppointmentView | null {
  const a = s.appointments.find((x) => x.cancelToken === token);
  const t = a && s.appointmentTypes.find((x) => x.id === a.typeId);
  const b = a && s.businesses.find((x) => x.id === a.businessId);
  if (!a || !t || !b) return null;
  return { token, status: a.status, typeName: t.name, durationMin: t.durationMin, startsAt: a.startsAt, endsAt: a.endsAt, guestName: a.guestName, guestTimezone: a.guestTimezone, businessName: b.name, businessSlug: b.slug, location: t.location, locationDetail: a.status === "confirmed" ? t.locationDetail : null, canCancel: a.status === "confirmed" && a.startsAt > now.toISOString() };
}

export function cancelByGuest(s: DbState, token: string, now: Date): BookingResult {
  const a = s.appointments.find((x) => x.cancelToken === token);
  const t = a && s.appointmentTypes.find((x) => x.id === a.typeId);
  const b = a && s.businesses.find((x) => x.id === a.businessId);
  if (!a || !t || !b) throw notFound("Rendez-vous introuvable.");
  if (a.status !== "confirmed" || a.startsAt <= now.toISOString()) throw invalidState("Ce rendez-vous ne peut plus être annulé.");
  a.status = "cancelled";
  a.cancelledAt = now.toISOString();
  a.cancelledBy = "guest";
  a.updatedAt = a.cancelledAt;
  return { appointment: a, type: t, business: b };
}
