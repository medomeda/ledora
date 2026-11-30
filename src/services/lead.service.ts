import { canManageLead, canManageTag } from "@/lib/permissions";
import { TAG_COLORS } from "@/lib/constants/labels";
import { normalizeEmail, stripHtml } from "@/lib/utils/text";
import { leadTemperature, type TemperatureResult } from "@/lib/crm/temperature";
import { isoNow, requireBusiness, type Ctx } from "@/server/context";
import type { DbState } from "@/server/db/store";
import { notFound, validation } from "@/server/errors";
import { newId } from "@/server/ids";
import type { Appointment, AppointmentType, Business, Lead, LeadNote, LeadStatus, QuizConfig, Tag } from "@/types/domain";

/** CRM de prospection (PRD §6.7) : un contact par email et par business, plusieurs participations. */

export interface ContactInput {
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
}

/** Création ou mise à jour d'un contact : l'email normalisé est la clé (aucun doublon), les anciennes données ne sont pas effacées par du vide. */
export function upsertLead(s: DbState, business: Business, input: ContactInput, now: Date): { lead: Lead; created: boolean } {
  const email = normalizeEmail(input.email);
  const at = now.toISOString();
  const existing = s.leads.find((l) => l.businessId === business.id && l.email === email);
  if (existing) {
    existing.firstName = stripHtml(input.firstName).trim() || existing.firstName;
    if (input.lastName?.trim()) existing.lastName = stripHtml(input.lastName).trim();
    if (input.phone?.trim()) existing.phone = stripHtml(input.phone).trim();
    existing.lastInteractionAt = at;
    existing.updatedAt = at;
    return { lead: existing, created: false };
  }
  const lead: Lead = {
    id: newId(),
    businessId: business.id,
    firstName: stripHtml(input.firstName).trim(),
    lastName: stripHtml(input.lastName ?? "").trim(),
    email,
    phone: stripHtml(input.phone ?? "").trim(),
    status: "new",
    lastInteractionAt: at,
    followUpAt: null,
    createdAt: at,
    updatedAt: at,
  };
  s.leads.push(lead);
  return { lead, created: true };
}

export function ensureTag(s: DbState, business: Business, nameRaw: string, now: Date): Tag {
  const name = stripHtml(nameRaw).trim().slice(0, 40);
  if (!name) throw validation("Le tag est vide.");
  const existing = s.tags.find((t) => t.businessId === business.id && t.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const used = s.tags.filter((t) => t.businessId === business.id).length;
  const tag: Tag = { id: newId(), businessId: business.id, name, color: TAG_COLORS[used % TAG_COLORS.length]!, createdAt: now.toISOString() };
  s.tags.push(tag);
  return tag;
}

export function attachTag(s: DbState, lead: Lead, tag: Tag) {
  if (!s.leadTags.some((lt) => lt.leadId === lead.id && lt.tagId === tag.id)) s.leadTags.push({ leadId: lead.id, tagId: tag.id });
}

// ---- Lecture ----------------------------------------------------------------------------------------------------

export interface LeadFilters {
  q?: string;
  quizId?: string;
  profile?: string;
  status?: LeadStatus;
  /** Prospects ayant participé à plusieurs quiz (ou plusieurs fois). */
  multiple?: boolean;
  tagId?: string;
  /** Vue rapide : prospects nouveaux, à relancer (échéance atteinte) ou chauds. */
  view?: "new" | "followup" | "hot";
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface LeadRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  status: LeadStatus;
  createdAt: string;
  lastInteractionAt: string | null;
  profileName: string | null;
  score: number | null;
  maxScore: number | null;
  originQuizTitle: string | null;
  participations: number;
  followUpAt: string | null;
  /** Relance arrivée à échéance (aujourd'hui ou en retard) sur un prospect encore actif. */
  followUpDue: boolean;
  temperature: TemperatureResult;
  tags: Array<{ id: string; name: string; color: string }>;
}

export interface LeadPage {
  rows: LeadRow[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}

function quizTitle(s: Readonly<DbState>, quizId: string): string | null {
  return s.quizzes.find((q) => q.id === quizId)?.config.title ?? null;
}

/** Jour (AAAA-MM-JJ, UTC) d'une date ISO : les relances se comparent au jour, pas à l'heure. */
const dayOf = (iso: string) => iso.slice(0, 10);
const isClosed = (l: Lead) => l.status === "converted" || l.status === "not_interested";
export const isFollowUpDue = (l: Lead, now: Date) => !!l.followUpAt && !isClosed(l) && dayOf(l.followUpAt) <= dayOf(now.toISOString());

function temperatureOf(s: Readonly<DbState>, lead: Lead, now: Date): TemperatureResult {
  const subs = s.quizSubmissions.filter((x) => x.leadId === lead.id);
  const latestConsent = s.leadSubmissions.filter((ls) => ls.leadId === lead.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return leadTemperature(
    { status: lead.status, hasPhone: !!lead.phone, marketingConsent: latestConsent?.marketingConsent ?? false, completedParticipations: subs.filter((x) => x.status === "completed").length, appointments: appointmentCount(s, lead), createdAt: lead.createdAt },
    now,
  );
}

/** Rendez-vous non annulés pris par ce prospect (branché sur le module de rendez-vous). */
function appointmentCount(s: Readonly<DbState>, lead: Lead): number {
  return s.appointments.filter((a) => a.leadId === lead.id && a.status !== "cancelled").length;
}

function toRow(s: Readonly<DbState>, lead: Lead, now: Date): LeadRow {
  const subs = s.quizSubmissions.filter((x) => x.leadId === lead.id).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const completed = subs.filter((x) => x.status === "completed");
  const latest = completed[completed.length - 1];
  const first = subs[0];
  const tagIds = s.leadTags.filter((lt) => lt.leadId === lead.id).map((lt) => lt.tagId);
  return {
    id: lead.id,
    firstName: lead.firstName,
    lastName: lead.lastName,
    email: lead.email,
    phone: lead.phone,
    status: lead.status,
    createdAt: lead.createdAt,
    lastInteractionAt: lead.lastInteractionAt,
    profileName: latest?.profileName ?? null,
    score: latest ? latest.totalScore : null,
    maxScore: latest ? latest.maxScore : null,
    originQuizTitle: first ? quizTitle(s, first.quizId) : null,
    participations: subs.length,
    followUpAt: lead.followUpAt,
    followUpDue: isFollowUpDue(lead, now),
    temperature: temperatureOf(s, lead, now),
    tags: s.tags.filter((t) => tagIds.includes(t.id)).map((t) => ({ id: t.id, name: t.name, color: t.color })),
  };
}

export function listLeads(s: Readonly<DbState>, ctx: Ctx, f: LeadFilters = {}): LeadPage {
  const business = requireBusiness(s, ctx);
  const q = f.q?.trim().toLowerCase();
  let rows = s.leads.filter((l) => l.businessId === business.id);
  if (q) rows = rows.filter((l) => `${l.firstName} ${l.lastName} ${l.email}`.toLowerCase().includes(q));
  if (f.status) rows = rows.filter((l) => l.status === f.status);
  if (f.view === "new") rows = rows.filter((l) => l.status === "new");
  if (f.view === "followup") rows = rows.filter((l) => isFollowUpDue(l, ctx.now));
  if (f.view === "hot") rows = rows.filter((l) => temperatureOf(s, l, ctx.now).level === "hot");
  if (f.multiple) rows = rows.filter((l) => s.quizSubmissions.filter((x) => x.leadId === l.id).length > 1);
  if (f.tagId) rows = rows.filter((l) => s.leadTags.some((lt) => lt.leadId === l.id && lt.tagId === f.tagId));
  if (f.from) rows = rows.filter((l) => l.createdAt >= `${f.from}T00:00:00`);
  if (f.to) rows = rows.filter((l) => l.createdAt <= `${f.to}T23:59:59.999`);
  if (f.quizId || f.profile) {
    rows = rows.filter((l) => {
      const subs = s.quizSubmissions.filter((x) => x.leadId === l.id && x.status === "completed");
      return subs.some((x) => (!f.quizId || x.quizId === f.quizId) && (!f.profile || x.profileName === f.profile));
    });
  }
  // Relances : la plus ancienne échéance d'abord ; sinon, les plus récents d'abord.
  if (f.view === "followup") rows.sort((a, b) => (a.followUpAt ?? "").localeCompare(b.followUpAt ?? ""));
  else rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pageSize = f.pageSize ?? 20;
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, f.page ?? 1), pages);
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize).map((l) => toRow(s, l, ctx.now)), total, page, pages, pageSize };
}

export interface CrmOverview {
  total: number;
  newCount: number;
  newThisWeek: number;
  dueCount: number;
  hotCount: number;
  /** Prochains prospects à relancer (échéance atteinte), les plus en retard d'abord. */
  due: LeadRow[];
}

/** Synthèse affichée en tête du CRM : qui contacter aujourd'hui. */
export function crmOverview(s: Readonly<DbState>, ctx: Ctx, dueLimit = 5): CrmOverview {
  const business = requireBusiness(s, ctx);
  const leads = s.leads.filter((l) => l.businessId === business.id);
  const weekAgo = new Date(ctx.now.getTime() - 7 * 86_400_000).toISOString();
  const due = leads.filter((l) => isFollowUpDue(l, ctx.now)).sort((a, b) => (a.followUpAt ?? "").localeCompare(b.followUpAt ?? ""));
  return {
    total: leads.length,
    newCount: leads.filter((l) => l.status === "new").length,
    newThisWeek: leads.filter((l) => l.createdAt >= weekAgo).length,
    dueCount: due.length,
    hotCount: leads.filter((l) => temperatureOf(s, l, ctx.now).level === "hot").length,
    due: due.slice(0, dueLimit).map((l) => toRow(s, l, ctx.now)),
  };
}

/** Noms de profils connus (toutes versions confondues) — alimente le filtre « Profil ». */
export function listProfileNames(s: Readonly<DbState>, ctx: Ctx): string[] {
  const business = requireBusiness(s, ctx);
  return [...new Set(s.quizSubmissions.filter((x) => x.businessId === business.id && x.profileName).map((x) => x.profileName!))].sort((a, b) => a.localeCompare(b, "fr"));
}

export function listTags(s: Readonly<DbState>, ctx: Ctx): Array<Tag & { count: number }> {
  const business = requireBusiness(s, ctx);
  return s.tags
    .filter((t) => t.businessId === business.id)
    .map((t) => ({ ...t, count: s.leadTags.filter((lt) => lt.tagId === t.id).length }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export interface ParticipationView {
  submissionId: string;
  quizId: string;
  quizTitle: string;
  /** Objectif du quiz (champ « objectif » du créateur), lu dans la version à laquelle le participant a répondu. */
  objective: string;
  versionNumber: number | null;
  status: string;
  totalScore: number;
  maxScore: number;
  profileName: string | null;
  source: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  startedAt: string;
  completedAt: string | null;
  marketingConsent: boolean;
  consentedAt: string | null;
  consentPolicyVersion: string;
  /** Réponses lues avec la configuration figée de la version à laquelle le participant a répondu. */
  answers: Array<{ question: string; choices: string[]; score: number }>;
}

export interface TimelineEvent {
  id: string;
  kind: "created" | "quiz" | "note" | "appointment" | "cancelled";
  at: string;
  title: string;
  detail?: string;
  /** Date du rendez-vous concerné (à afficher dans le fuseau de l'entrepreneur). */
  when?: string;
}

export interface LeadAppointment {
  id: string;
  typeName: string;
  startsAt: string;
  endsAt: string;
  status: Appointment["status"];
  location: AppointmentType["location"];
  locationDetail: string;
  guestNote: string;
}

export interface LeadDetail {
  lead: Lead;
  tags: Array<{ id: string; name: string; color: string }>;
  notes: LeadNote[];
  participations: ParticipationView[];
  temperature: TemperatureResult;
  followUpDue: boolean;
  /** Tout ce qui est arrivé à ce prospect, du plus récent au plus ancien. */
  timeline: TimelineEvent[];
  appointments: LeadAppointment[];
  /** Matière des messages pré-remplis : dernier quiz terminé et profil obtenu. */
  lastQuizTitle: string | null;
  lastProfileName: string | null;
  businessName: string;
  /** Fuseau de l'entrepreneur, pour afficher les rendez-vous. */
  timezone: string;
  /** Adresse (relative) de la page publique de rendez-vous, si l'entrepreneur en propose : un seul type → lien direct, sinon la page de choix. */
  bookingPath: string | null;
}

export function getLead(s: Readonly<DbState>, ctx: Ctx, leadId: string): LeadDetail {
  const business = requireBusiness(s, ctx);
  const lead = s.leads.find((l) => l.id === leadId);
  if (!canManageLead(business, lead)) throw notFound("Prospect introuvable.");
  const participations: ParticipationView[] = s.quizSubmissions
    .map((x, order) => ({ x, order }))
    .filter(({ x }) => x.leadId === lead.id)
    // Plus récente d'abord ; à horodatage égal, la dernière enregistrée l'emporte (ordre d'insertion).
    .sort((a, b) => b.x.startedAt.localeCompare(a.x.startedAt) || b.order - a.order)
    .map(({ x }) => x)
    .map((x) => {
      const version = s.quizVersions.find((v) => v.id === x.versionId);
      const config: QuizConfig | undefined = version?.config;
      const consent = s.leadSubmissions.find((ls) => ls.submissionId === x.id && ls.leadId === lead.id);
      return {
        submissionId: x.id,
        quizId: x.quizId,
        quizTitle: config?.title ?? quizTitle(s, x.quizId) ?? "Quiz supprimé",
        objective: config?.objective ?? "",
        versionNumber: version?.version ?? null,
        status: x.status,
        totalScore: x.totalScore,
        maxScore: x.maxScore,
        profileName: x.profileName,
        source: x.source,
        utmSource: x.utmSource,
        utmMedium: x.utmMedium,
        utmCampaign: x.utmCampaign,
        startedAt: x.startedAt,
        completedAt: x.completedAt,
        marketingConsent: consent?.marketingConsent ?? false,
        consentedAt: consent?.consentedAt ?? null,
        consentPolicyVersion: consent?.consentPolicyVersion ?? "",
        answers: x.answers.map((a) => {
          const question = config?.questions.find((q) => q.id === a.questionId);
          return { question: question?.title ?? "Question supprimée", choices: a.optionIds.map((oid) => question?.options.find((o) => o.id === oid)?.label ?? "—"), score: a.scoreAwarded };
        }),
      };
    });
  const tagIds = s.leadTags.filter((lt) => lt.leadId === lead.id).map((lt) => lt.tagId);
  const notes = s.leadNotes.filter((n) => n.leadId === lead.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const typeOf = (id: string) => s.appointmentTypes.find((t) => t.id === id);
  const appointments: LeadAppointment[] = s.appointments
    .filter((a) => a.leadId === lead.id)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .map((a) => ({ id: a.id, typeName: typeOf(a.typeId)?.name ?? "Rendez-vous", startsAt: a.startsAt, endsAt: a.endsAt, status: a.status, location: typeOf(a.typeId)?.location ?? "video", locationDetail: typeOf(a.typeId)?.locationDetail ?? "", guestNote: a.guestNote }));
  const done = participations.filter((p) => p.status === "completed");
  const timeline: TimelineEvent[] = [
    { id: `created-${lead.id}`, kind: "created", at: lead.createdAt, title: "Entre dans votre CRM", detail: participations.length ? `Via « ${participations[participations.length - 1]!.quizTitle} »` : undefined } satisfies TimelineEvent,
    ...done.map((p): TimelineEvent => ({ id: `quiz-${p.submissionId}`, kind: "quiz", at: p.completedAt ?? p.startedAt, title: `A terminé « ${p.quizTitle} »`, detail: `${p.profileName ? `Profil ${p.profileName} · ` : ""}score ${p.totalScore}/${p.maxScore}` })),
    ...notes.map((n): TimelineEvent => ({ id: `note-${n.id}`, kind: "note", at: n.createdAt, title: "Note ajoutée", detail: n.content.length > 140 ? `${n.content.slice(0, 140)}…` : n.content })),
    ...s.appointments.filter((a) => a.leadId === lead.id).flatMap((a): TimelineEvent[] => {
      const name = typeOf(a.typeId)?.name ?? "Rendez-vous";
      const ev: TimelineEvent[] = [{ id: `rdv-${a.id}`, kind: "appointment", at: a.createdAt, title: "A réservé un rendez-vous", detail: name, when: a.startsAt }];
      if (a.status === "cancelled" && a.cancelledAt) ev.push({ id: `rdv-x-${a.id}`, kind: "cancelled", at: a.cancelledAt, title: a.cancelledBy === "owner" ? "Rendez-vous annulé par vous" : "A annulé son rendez-vous", detail: name });
      return ev;
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return {
    lead,
    tags: s.tags.filter((t) => tagIds.includes(t.id)).map((t) => ({ id: t.id, name: t.name, color: t.color })),
    notes,
    participations,
    temperature: temperatureOf(s, lead, ctx.now),
    followUpDue: isFollowUpDue(lead, ctx.now),
    timeline,
    appointments,
    lastQuizTitle: done[0]?.quizTitle ?? null,
    lastProfileName: done[0]?.profileName ?? null,
    businessName: business.name,
    timezone: s.bookingSettings.find((x) => x.businessId === business.id)?.timezone ?? "Africa/Abidjan",
    bookingPath: (() => { const active = s.appointmentTypes.filter((t) => t.businessId === business.id && t.active); return active.length === 0 ? null : active.length === 1 ? `/rdv/${business.slug}/${active[0]!.slug}` : `/rdv/${business.slug}`; })(),
  };
}

// ---- Écriture ---------------------------------------------------------------------------------------------------

function requireLead(s: Readonly<DbState>, ctx: Ctx, leadId: string): { business: Business; lead: Lead } {
  const business = requireBusiness(s, ctx);
  const lead = s.leads.find((l) => l.id === leadId);
  if (!canManageLead(business, lead)) throw notFound("Prospect introuvable.");
  return { business, lead };
}

export function updateLeadStatus(s: DbState, ctx: Ctx, leadId: string, status: LeadStatus): Lead {
  const { lead } = requireLead(s, ctx, leadId);
  lead.status = status;
  if (isClosed(lead)) lead.followUpAt = null; // un prospect clos n'a plus de relance à faire
  lead.lastInteractionAt = isoNow(ctx);
  lead.updatedAt = lead.lastInteractionAt;
  return lead;
}

/** Programme (date AAAA-MM-JJ) ou retire (`null`) la relance d'un prospect. La date ne peut pas être passée de plus d'un jour (fuseaux). */
export function setFollowUp(s: DbState, ctx: Ctx, leadId: string, date: string | null): Lead {
  const { lead } = requireLead(s, ctx, leadId);
  if (date === null) {
    lead.followUpAt = null;
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw validation("Date de relance invalide.");
    if (isClosed(lead)) throw validation("Ce prospect est clos : aucune relance à prévoir.");
    lead.followUpAt = `${date}T12:00:00.000Z`;
  }
  lead.updatedAt = isoNow(ctx);
  return lead;
}

/** Relance faite : elle est retirée et le prospect compte une interaction de plus. */
export function completeFollowUp(s: DbState, ctx: Ctx, leadId: string): Lead {
  const { lead } = requireLead(s, ctx, leadId);
  lead.followUpAt = null;
  lead.lastInteractionAt = isoNow(ctx);
  lead.updatedAt = lead.lastInteractionAt;
  return lead;
}

export function updateLeadInfo(s: DbState, ctx: Ctx, leadId: string, input: { firstName: string; lastName: string; phone: string }): Lead {
  const { lead } = requireLead(s, ctx, leadId);
  lead.firstName = stripHtml(input.firstName).trim();
  lead.lastName = stripHtml(input.lastName).trim();
  lead.phone = stripHtml(input.phone).trim();
  lead.updatedAt = isoNow(ctx);
  return lead;
}

export function addNote(s: DbState, ctx: Ctx, leadId: string, content: string): LeadNote {
  const { lead } = requireLead(s, ctx, leadId);
  const at = isoNow(ctx);
  const note: LeadNote = { id: newId(), leadId: lead.id, content: stripHtml(content).trim(), createdAt: at, updatedAt: at };
  s.leadNotes.push(note);
  lead.lastInteractionAt = at;
  return note;
}

export function deleteNote(s: DbState, ctx: Ctx, noteId: string): void {
  const business = requireBusiness(s, ctx);
  const note = s.leadNotes.find((n) => n.id === noteId);
  const lead = note && s.leads.find((l) => l.id === note.leadId);
  if (!note || !canManageLead(business, lead)) throw notFound("Note introuvable.");
  s.leadNotes = s.leadNotes.filter((n) => n.id !== noteId);
}

export function addLeadTag(s: DbState, ctx: Ctx, leadId: string, name: string): Tag {
  const { business, lead } = requireLead(s, ctx, leadId);
  const tag = ensureTag(s, business, name, ctx.now);
  attachTag(s, lead, tag);
  return tag;
}

export function removeLeadTag(s: DbState, ctx: Ctx, leadId: string, tagId: string): void {
  const { business, lead } = requireLead(s, ctx, leadId);
  const tag = s.tags.find((t) => t.id === tagId);
  if (!canManageTag(business, tag)) throw notFound("Tag introuvable.");
  s.leadTags = s.leadTags.filter((lt) => !(lt.leadId === lead.id && lt.tagId === tag.id));
}

/**
 * Droit à l'effacement (PRD §12) : le contact, ses notes, tags et consentements sont supprimés ; ses participations
 * sont ANONYMISÉES (lien retiré) pour que les statistiques du quiz restent justes.
 */
export function deleteLead(s: DbState, ctx: Ctx, leadId: string): void {
  const { lead } = requireLead(s, ctx, leadId);
  for (const sub of s.quizSubmissions) if (sub.leadId === lead.id) sub.leadId = null;
  s.leadSubmissions = s.leadSubmissions.filter((ls) => ls.leadId !== lead.id);
  s.appointments = s.appointments.filter((a) => a.leadId !== lead.id); // coordonnées du visiteur : effacées aussi
  s.leadNotes = s.leadNotes.filter((n) => n.leadId !== lead.id);
  s.leadTags = s.leadTags.filter((lt) => lt.leadId !== lead.id);
  s.leads = s.leads.filter((l) => l.id !== lead.id);
}
