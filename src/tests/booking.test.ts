import { describe, expect, it } from "vitest";
import { buildIcs } from "@/lib/booking/ics";
import { computeSlots, defaultWeekly, validateWeekly } from "@/lib/booking/slots";
import { addDays, isValidTimezone, localDate, TIMEZONES, weekdayOf, zonedToUtc } from "@/lib/booking/time";
import { ctxFor } from "@/server/context";
import { bookAppointment, cancelByGuest, cancelByOwner, createType, deleteType, guestAppointment, listAppointments, publicAvailability, publicBookingPage, saveSettings, setOutcome, updateType } from "@/services/booking.service";
import { getLead } from "@/services/lead.service";
import { makeWorld } from "@/tests/helpers";

// Lundi 14 décembre 2026, 08:00 UTC (= 08:00 à Abidjan, 09:00 à Paris).
const NOW = new Date("2026-12-14T08:00:00.000Z");
const settings = (over: Partial<Parameters<typeof saveSettings>[2]> = {}) => ({ timezone: "Africa/Abidjan", weekly: defaultWeekly(), blockedDates: [] as string[], minNoticeHours: 2, horizonDays: 14, ...over });
const typeInput = { name: "Diagnostic offert", description: "30 minutes pour faire le point", durationMin: 30, location: "video" as const, locationDetail: "https://meet.example/abc", active: true };
const guest = (startsAt: string, email = "awa@example.com") => ({ startsAt, name: "Awa Koné", email, phone: "+225 07 00 00 00 00", note: "Parler du budget", timezone: "Europe/Paris" });

function setup() {
  const w = makeWorld();
  const ctx = { ...ctxFor(w.user.id), now: NOW };
  saveSettings(w.s, ctx, settings());
  const type = createType(w.s, ctx, typeInput);
  return { ...w, ctx, type };
}

describe("rendez-vous : fuseaux et créneaux", () => {
  it("convertit une heure locale en UTC, y compris avec changement d'heure", () => {
    expect(zonedToUtc("2026-12-14", "09:00", "Africa/Abidjan").toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(zonedToUtc("2026-12-14", "09:00", "Europe/Paris").toISOString()).toBe("2026-12-14T08:00:00.000Z"); // hiver : UTC+1
    expect(zonedToUtc("2026-07-14", "09:00", "Europe/Paris").toISOString()).toBe("2026-07-14T07:00:00.000Z"); // été : UTC+2
    expect(localDate(new Date("2026-12-14T23:30:00.000Z"), "Europe/Paris")).toBe("2026-12-15");
    expect(weekdayOf("2026-12-14")).toBe("mon");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("la liste de fuseaux ne contient que des fuseaux valides", () => {
    expect(TIMEZONES.filter((z) => !isValidTimezone(z))).toEqual([]);
  });

  it("propose les créneaux dans les plages, après le délai de prévenance, et pas le week-end", () => {
    const slots = computeSlots(settings(), 30, [], NOW);
    expect(slots[0]).toBe("2026-12-14T10:00:00.000Z"); // 08:00 + 2 h de délai → premier créneau à 10:00 (plage 09-12)
    expect(slots).toContain("2026-12-14T11:30:00.000Z");
    expect(slots).not.toContain("2026-12-14T12:00:00.000Z"); // pause de midi
    expect(slots).toContain("2026-12-14T14:00:00.000Z");
    expect(slots.some((s) => ["sat", "sun"].includes(weekdayOf(s.slice(0, 10))))).toBe(false);
    expect(slots.every((s) => new Date(s).getTime() <= NOW.getTime() + 14 * 86_400_000)).toBe(true);
  });

  it("exclut les jours bloqués et les créneaux qui chevauchent un rendez-vous", () => {
    const blocked = computeSlots(settings({ blockedDates: ["2026-12-15"] }), 30, [], NOW);
    expect(blocked.some((s) => s.startsWith("2026-12-15"))).toBe(false);
    const busy = [{ start: new Date("2026-12-15T10:00:00.000Z"), end: new Date("2026-12-15T10:30:00.000Z") }];
    const slots = computeSlots(settings(), 30, busy, NOW);
    expect(slots).not.toContain("2026-12-15T10:00:00.000Z");
    expect(slots).toContain("2026-12-15T10:30:00.000Z");
    // Un rendez-vous d'une heure ne peut pas commencer à 09:30 s'il chevauche celui de 10:00.
    expect(computeSlots(settings(), 60, busy, NOW)).not.toContain("2026-12-15T09:30:00.000Z");
  });

  it("valide les horaires saisis", () => {
    expect(validateWeekly(defaultWeekly())).toBeNull();
    expect(validateWeekly({ ...defaultWeekly(), mon: [{ start: "10:00", end: "09:00" }] })).toMatch(/après le début/);
    expect(validateWeekly({ ...defaultWeekly(), mon: [{ start: "09:00", end: "12:00" }, { start: "11:00", end: "13:00" }] })).toMatch(/chevauch/);
    expect(validateWeekly({ ...defaultWeekly(), mon: [{ start: "9h", end: "12:00" }] })).toMatch(/heure invalide/);
  });
});

describe("rendez-vous : réservation", () => {
  it("réserve un créneau, crée le prospect dans le CRM et l'affiche dans sa fiche", () => {
    const w = setup();
    const slot = publicAvailability(w.s, w.type.slug, NOW)!.slots[0]!;
    const { appointment } = bookAppointment(w.s, w.type.slug, guest(slot), NOW);
    expect(appointment).toMatchObject({ status: "confirmed", guestEmail: "awa@example.com", startsAt: slot });
    expect(appointment.endsAt).toBe(new Date(new Date(slot).getTime() + 30 * 60_000).toISOString());
    const lead = w.s.leads.find((l) => l.email === "awa@example.com")!;
    expect(lead).toMatchObject({ firstName: "Awa", lastName: "Koné", status: "to_contact" });
    const detail = getLead(w.s, w.ctx, lead.id);
    expect(detail.appointments).toHaveLength(1);
    expect(detail.timeline.some((e) => e.kind === "appointment")).toBe(true);
    expect(detail.temperature.reasons).toContain("A pris rendez-vous");
    // Le créneau réservé n'est plus proposé.
    expect(publicAvailability(w.s, w.type.slug, NOW)!.slots).not.toContain(slot);
  });

  it("empêche la double réservation et refuse un créneau qui n'a jamais été proposé", () => {
    const w = setup();
    const slot = publicAvailability(w.s, w.type.slug, NOW)!.slots[0]!;
    bookAppointment(w.s, w.type.slug, guest(slot), NOW);
    expect(() => bookAppointment(w.s, w.type.slug, guest(slot, "autre@example.com"), NOW)).toThrow(/n'est plus disponible/);
    expect(() => bookAppointment(w.s, w.type.slug, guest("2026-12-19T10:00:00.000Z", "x@example.com"), NOW)).toThrow(); // samedi
    expect(() => bookAppointment(w.s, w.type.slug, guest("2026-12-14T08:30:00.000Z", "y@example.com"), NOW)).toThrow(); // avant le délai de prévenance
    expect(() => bookAppointment(w.s, w.type.slug, guest("pas-une-date"), NOW)).toThrow();
  });

  it("valide les coordonnées et limite les rendez-vous à venir par personne", () => {
    const w = setup();
    const slots = publicAvailability(w.s, w.type.slug, NOW)!.slots;
    expect(() => bookAppointment(w.s, w.type.slug, { ...guest(slots[0]!), email: "pas-un-email" }, NOW)).toThrow();
    expect(() => bookAppointment(w.s, w.type.slug, { ...guest(slots[0]!), name: "  " }, NOW)).toThrow();
    for (let i = 0; i < 3; i++) bookAppointment(w.s, w.type.slug, guest(slots[i * 2]!), NOW);
    expect(() => bookAppointment(w.s, w.type.slug, guest(slots[8]!), NOW)).toThrow(/déjà 3 rendez-vous/);
  });

  it("retrouve le prospect existant par son e-mail au lieu d'en créer un second", () => {
    const w = setup();
    const slots = publicAvailability(w.s, w.type.slug, NOW)!.slots;
    bookAppointment(w.s, w.type.slug, guest(slots[0]!, "Awa@Example.com"), NOW);
    bookAppointment(w.s, w.type.slug, guest(slots[2]!, "awa@example.com"), NOW);
    expect(w.s.leads).toHaveLength(1);
  });

  it("n'expose rien d'un type désactivé ni d'un espace suspendu", () => {
    const w = setup();
    expect(publicBookingPage(w.s)!.types).toHaveLength(1);
    updateType(w.s, w.ctx, w.type.id, { ...typeInput, active: false });
    expect(publicBookingPage(w.s)).toBeNull();
    expect(publicAvailability(w.s, w.type.slug, NOW)).toBeNull();
    updateType(w.s, w.ctx, w.type.id, typeInput);
    w.s.businesses[0]!.status = "suspended";
    expect(publicBookingPage(w.s)).toBeNull();
  });
});

describe("rendez-vous : annulation et suivi", () => {
  it("le visiteur annule avec son lien secret ; le créneau est libéré ; pas deux fois", () => {
    const w = setup();
    const slot = publicAvailability(w.s, w.type.slug, NOW)!.slots[0]!;
    const { appointment } = bookAppointment(w.s, w.type.slug, guest(slot), NOW);
    const view = guestAppointment(w.s, appointment.cancelToken, NOW)!;
    expect(view).toMatchObject({ status: "confirmed", canCancel: true, locationDetail: "https://meet.example/abc" });
    expect(guestAppointment(w.s, "mauvais-jeton", NOW)).toBeNull();
    cancelByGuest(w.s, appointment.cancelToken, NOW);
    expect(guestAppointment(w.s, appointment.cancelToken, NOW)).toMatchObject({ status: "cancelled", canCancel: false, locationDetail: null });
    expect(() => cancelByGuest(w.s, appointment.cancelToken, NOW)).toThrow();
    expect(publicAvailability(w.s, w.type.slug, NOW)!.slots).toContain(slot);
    expect(w.s.appointments[0]!.cancelledBy).toBe("guest");
  });

  it("l'entrepreneur annule, renseigne l'issue d'un rendez-vous passé et le lie au prospect", () => {
    const w = setup();
    const slots = publicAvailability(w.s, w.type.slug, NOW)!.slots;
    const a1 = bookAppointment(w.s, w.type.slug, guest(slots[0]!), NOW).appointment;
    const a2 = bookAppointment(w.s, w.type.slug, guest(slots[2]!), NOW).appointment;
    expect(listAppointments(w.s, w.ctx).upcoming).toHaveLength(2);
    cancelByOwner(w.s, w.ctx, a2.id);
    expect(listAppointments(w.s, w.ctx)).toMatchObject({ upcoming: expect.any(Array), cancelled: [expect.objectContaining({ id: a2.id })] });
    expect(() => setOutcome(w.s, w.ctx, a1.id, "completed")).toThrow(/pas encore eu lieu/);
    const later = { ...w.ctx, now: new Date("2026-12-20T00:00:00.000Z") };
    expect(listAppointments(w.s, later).past[0]).toMatchObject({ id: a1.id, needsOutcome: true });
    setOutcome(w.s, later, a1.id, "completed");
    expect(listAppointments(w.s, later).past[0]).toMatchObject({ status: "completed", needsOutcome: false });
    expect(() => setOutcome(w.s, later, a2.id, "completed")).toThrow();
  });

  it("refuse de supprimer un type qui a des rendez-vous à venir, et cloisonne les espaces", () => {
    const w = setup();
    const slot = publicAvailability(w.s, w.type.slug, NOW)!.slots[0]!;
    const { appointment } = bookAppointment(w.s, w.type.slug, guest(slot), NOW);
    expect(() => deleteType(w.s, w.ctx, w.type.id)).toThrow(/rendez-vous à venir/);
    const other = makeWorld("autre@test.dev");
    other.s.appointments = w.s.appointments; other.s.appointmentTypes = w.s.appointmentTypes;
    expect(() => cancelByOwner(other.s, ctxFor(other.user.id), appointment.id)).toThrow();
    expect(() => updateType(other.s, ctxFor(other.user.id), w.type.id, typeInput)).toThrow();
    cancelByOwner(w.s, w.ctx, appointment.id);
    deleteType(w.s, w.ctx, w.type.id);
    expect(w.s.appointmentTypes).toHaveLength(0);
  });

  it("garde un lien stable à la modification, génère des liens uniques et valide les types", () => {
    const w = setup();
    const t2 = createType(w.s, w.ctx, typeInput);
    expect(t2.slug).toBe(`${w.type.slug}-2`);
    updateType(w.s, w.ctx, w.type.id, { ...typeInput, name: "Autre nom" });
    expect(w.s.appointmentTypes.find((t) => t.id === w.type.id)!.slug).toBe(w.type.slug);
    expect(() => createType(w.s, w.ctx, { ...typeInput, name: " " })).toThrow();
    expect(() => createType(w.s, w.ctx, { ...typeInput, locationDetail: "" })).toThrow(/lien/);
    expect(() => createType(w.s, w.ctx, { ...typeInput, locationDetail: "pas un lien" })).toThrow();
    expect(() => createType(w.s, w.ctx, { ...typeInput, durationMin: 25 })).toThrow();
    expect(() => createType(w.s, w.ctx, { ...typeInput, location: "phone", locationDetail: "" })).not.toThrow();
  });

  it("refuse des disponibilités invalides", () => {
    const w = setup();
    expect(() => saveSettings(w.s, w.ctx, settings({ timezone: "Mars/Olympus" }))).toThrow();
    expect(() => saveSettings(w.s, w.ctx, settings({ horizonDays: 0 }))).toThrow();
    expect(() => saveSettings(w.s, w.ctx, settings({ minNoticeHours: -1 }))).toThrow();
    expect(() => saveSettings(w.s, w.ctx, settings({ weekly: { ...defaultWeekly(), tue: [{ start: "12:00", end: "09:00" }] } }))).toThrow();
  });
});

describe("rendez-vous : fichier de calendrier", () => {
  it("produit un .ics valide avec échappement et retours à la ligne CRLF", () => {
    const ics = buildIcs({ uid: "abc", start: new Date("2026-12-14T10:00:00.000Z"), end: new Date("2026-12-14T10:30:00.000Z"), title: "Diagnostic, offert", description: "Ligne 1\nLigne 2; fin", location: "https://meet.example/abc" });
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTSTART:20261214T100000Z");
    expect(ics).toContain("SUMMARY:Diagnostic\\, offert");
    expect(ics).toContain("DESCRIPTION:Ligne 1\\nLigne 2\; fin");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(buildIcs({ uid: "x", start: NOW, end: NOW, title: "t", cancelled: true })).toContain("METHOD:CANCEL");
  });
});
