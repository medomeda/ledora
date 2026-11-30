import { describe, expect, it } from "vitest";
import { buildMessage, whatsappLink, whatsappNumber } from "@/lib/crm/messages";
import { leadTemperature } from "@/lib/crm/temperature";
import { ctxFor } from "@/server/context";
import { completeFollowUp, crmOverview, deleteLead, getLead, listLeads, setFollowUp, updateLeadStatus } from "@/services/lead.service";
import { completeQuiz, startQuiz, trackVisit } from "@/services/public.service";
import { answersFor, contact, publishedQuiz } from "@/tests/helpers";

function participate(w: ReturnType<typeof publishedQuiz>, session: string, email: string, phone = "") {
  trackVisit(w.s, w.quiz.slug, session, {});
  startQuiz(w.s, w.quiz.slug, session, {});
  return completeQuiz(w.s, w.quiz.slug, session, answersFor(w.quiz.config, 0), { ...contact(email, true), phone });
}

const NOW = new Date("2026-12-10T10:00:00.000Z");

describe("CRM : température", () => {
  const base = { status: "new" as const, hasPhone: false, marketingConsent: false, completedParticipations: 1, appointments: 0, createdAt: "2026-12-09T10:00:00.000Z" };

  it("un prospect récent avec téléphone et consentement est chaud ; un ancien sans coordonnées est froid", () => {
    expect(leadTemperature({ ...base, hasPhone: true, marketingConsent: true }, NOW).level).toBe("hot");
    expect(leadTemperature({ ...base, createdAt: "2026-08-01T10:00:00.000Z" }, NOW).level).toBe("cold");
  });

  it("un rendez-vous pris réchauffe fortement le prospect", () => {
    const old = { ...base, createdAt: "2026-08-01T10:00:00.000Z" };
    expect(leadTemperature({ ...old, appointments: 1 }, NOW).level).toBe("warm");
    expect(leadTemperature({ ...old, appointments: 1, hasPhone: true }, NOW).level).toBe("hot");
  });

  it("n'a pas de température pour un prospect clos, et explique ses raisons sinon", () => {
    expect(leadTemperature({ ...base, status: "converted" }, NOW).level).toBeNull();
    expect(leadTemperature({ ...base, status: "not_interested" }, NOW).reasons).toEqual([]);
    expect(leadTemperature({ ...base, hasPhone: true }, NOW).reasons).toContain("A laissé son téléphone");
  });
});

describe("CRM : relances", () => {
  it("programme, retire et termine une relance ; le jour compte, pas l'heure", () => {
    const w = publishedQuiz();
    participate(w, "session-fu-0000001", "a@example.com");
    const ctx = { ...ctxFor(w.user.id), now: NOW };
    const lead = w.s.leads[0]!;
    expect(lead.followUpAt).toBeNull();

    setFollowUp(w.s, ctx, lead.id, "2026-12-10");
    expect(listLeads(w.s, ctx, { view: "followup" }).total).toBe(1); // échéance = aujourd'hui
    setFollowUp(w.s, ctx, lead.id, "2026-12-11");
    expect(listLeads(w.s, ctx, { view: "followup" }).total).toBe(0); // demain : pas encore
    expect(crmOverview(w.s, ctx).dueCount).toBe(0);

    setFollowUp(w.s, ctx, lead.id, "2026-12-01");
    expect(crmOverview(w.s, ctx)).toMatchObject({ dueCount: 1, total: 1 });
    expect(crmOverview(w.s, ctx).due[0]!.followUpDue).toBe(true);

    completeFollowUp(w.s, ctx, lead.id);
    expect(w.s.leads[0]!.followUpAt).toBeNull();
    expect(w.s.leads[0]!.lastInteractionAt).toBe(NOW.toISOString());

    setFollowUp(w.s, ctx, lead.id, "2026-12-20");
    setFollowUp(w.s, ctx, lead.id, null);
    expect(w.s.leads[0]!.followUpAt).toBeNull();
  });

  it("refuse une date invalide et efface la relance d'un prospect clos", () => {
    const w = publishedQuiz();
    participate(w, "session-fu-0000002", "b@example.com");
    const ctx = { ...ctxFor(w.user.id), now: NOW };
    const lead = w.s.leads[0]!;
    expect(() => setFollowUp(w.s, ctx, lead.id, "demain")).toThrow();
    expect(() => setFollowUp(w.s, ctx, lead.id, "2026-13-45")).toThrow();
    setFollowUp(w.s, ctx, lead.id, "2026-12-01");
    updateLeadStatus(w.s, ctx, lead.id, "converted");
    expect(w.s.leads[0]!.followUpAt).toBeNull();
    expect(() => setFollowUp(w.s, ctx, lead.id, "2026-12-20")).toThrow();
    expect(crmOverview(w.s, ctx).dueCount).toBe(0);
  });

  it("ne laisse pas un autre espace programmer une relance", () => {
    const a = publishedQuiz();
    const b = publishedQuiz();
    participate(a, "session-fu-0000003", "c@example.com");
    expect(() => setFollowUp(b.s, ctx(b), a.s.leads[0]!.id, "2026-12-20")).toThrow();
  });

  it("vue « chauds » et chronologie du prospect", () => {
    const w = publishedQuiz();
    participate(w, "session-fu-0000004", "hot@example.com");
    w.s.leads[0]!.phone = "+225 07 00 00 00 00"; // le téléphone n'est collecté que si le quiz le demande
    const c = { ...ctxFor(w.user.id), now: new Date() };
    expect(listLeads(w.s, c, { view: "hot" }).total).toBe(1);
    const d = getLead(w.s, c, w.s.leads[0]!.id);
    expect(d.timeline.map((e) => e.kind)).toEqual(expect.arrayContaining(["created", "quiz"]));
    expect(d.lastQuizTitle).toBeTruthy();
    expect(d.temperature.level).toBe("hot");
  });

  it("la suppression d'un prospect efface aussi ses rendez-vous", () => {
    const w = publishedQuiz();
    participate(w, "session-fu-0000005", "d@example.com");
    const lead = w.s.leads[0]!;
    w.s.appointments.push({ id: "a1", businessId: w.business.id, typeId: "t1", leadId: lead.id, startsAt: NOW.toISOString(), endsAt: NOW.toISOString(), status: "confirmed", guestName: "D", guestEmail: "d@example.com", guestPhone: "", guestNote: "", guestTimezone: "UTC", cancelToken: "tok", cancelledAt: null, cancelledBy: null, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
    deleteLead(w.s, ctxFor(w.user.id), lead.id);
    expect(w.s.appointments).toHaveLength(0);
  });
});

const ctx = (w: { user: { id: string } }) => ctxFor(w.user.id);

describe("CRM : messages de contact", () => {
  it("construit les messages avec le prénom, le quiz et le profil, et le lien de rendez-vous", () => {
    const c = { firstName: "Awa", quizTitle: "Diagnostic finance", profileName: "Épargnant prudent", businessName: "Coach Test", bookingUrl: "https://x.test/rdv/coach" };
    expect(buildMessage("first", c).body).toContain("Awa");
    expect(buildMessage("first", c).body).toContain("Épargnant prudent");
    expect(buildMessage("appointment", c).body).toContain("https://x.test/rdv/coach");
    expect(buildMessage("appointment", { ...c, bookingUrl: null }).body).toContain("disponible");
    expect(buildMessage("followup", { ...c, quizTitle: null, profileName: null }).body).toContain("notre diagnostic");
  });

  it("prépare un lien WhatsApp valide", () => {
    expect(whatsappNumber("+225 07 01 02 03 04")).toBe("2250701020304");
    expect(whatsappNumber("00225 0701020304")).toBe("2250701020304");
    expect(whatsappLink("+33 6 12 34 56 78", "Bonjour & merci")).toBe("https://wa.me/33612345678?text=Bonjour%20%26%20merci");
  });
});
