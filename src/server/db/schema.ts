import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * Schéma PostgreSQL. Les colonnes portent exactement les noms des champs du modèle de domaine (types/domain.ts) :
 * la conversion ligne ↔ objet (db/mappers.ts) se limite aux dates et aux valeurs nulles.
 * Les structures imbriquées (configuration d'un quiz, réponses…) sont en JSONB.
 */
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  /** Champs « user » de Better Auth : name, email, emailVerified, image, createdAt, updatedAt (+ nos champs métier ci-dessous). */
  name: text("name").notNull().default(""),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("user"),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  lastLoginAt: ts("last_login_at"),
  disabledAt: ts("disabled_at"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

/** Table « account » de Better Auth : le mot de passe d'un utilisateur est le compte de fournisseur « credential ». */
export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [index("accounts_user_idx").on(t.userId), uniqueIndex("accounts_provider_uq").on(t.providerId, t.accountId)]);

/** Table « session » de Better Auth. */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  token: text("token").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("sessions_token_uq").on(t.token), index("sessions_user_idx").on(t.userId)]);

/** Table « verification » de Better Auth : jetons de réinitialisation de mot de passe (identifiant « reset-password:<jeton> », valeur = id de l'utilisateur). */
export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [index("verifications_identifier_idx").on(t.identifier)]);

export const businesses = pgTable("businesses", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  industry: text("industry").notNull().default(""),
  activityType: text("activity_type").notNull(),
  managerName: text("manager_name").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  logoUrl: text("logo_url"),
  website: text("website").notNull().default(""),
  whatsapp: text("whatsapp").notNull().default(""),
  bookingUrl: text("booking_url").notNull().default(""),
  offers: jsonb("offers").$type<string[]>().notNull(),
  plan: text("plan").notNull().default("free"),
  status: text("status").notNull().default("active"),
  suspendedAt: ts("suspended_at"),
  suspensionReason: text("suspension_reason").notNull().default(""),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("businesses_owner_uq").on(t.ownerId), uniqueIndex("businesses_slug_uq").on(t.slug)]);

export const quizzes = pgTable("quizzes", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("quiz"),
  slug: text("slug").notNull(),
  status: text("status").notNull(),
  config: jsonb("config").$type<unknown>().notNull(),
  publishedVersionId: text("published_version_id"),
  hasUnpublishedChanges: boolean("has_unpublished_changes").notNull().default(false),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
  publishedAt: ts("published_at"),
  archivedAt: ts("archived_at"),
}, (t) => [uniqueIndex("quizzes_slug_uq").on(t.slug), index("quizzes_business_idx").on(t.businessId)]);

export const quizVersions = pgTable("quiz_versions", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  config: jsonb("config").$type<unknown>().notNull(),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("quiz_versions_quiz_idx").on(t.quizId)]);

export const quizVisits = pgTable("quiz_visits", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  source: text("source").notNull(),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("quiz_visits_quiz_session_idx").on(t.quizId, t.sessionId), index("quiz_visits_created_idx").on(t.quizId, t.createdAt)]);

export const quizSubmissions = pgTable("quiz_submissions", {
  id: text("id").primaryKey(),
  quizId: text("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  versionId: text("version_id").notNull(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  leadId: text("lead_id"),
  status: text("status").notNull(),
  answers: jsonb("answers").$type<unknown>().notNull(),
  totalScore: integer("total_score").notNull().default(0),
  maxScore: integer("max_score").notNull().default(0),
  profileId: text("profile_id"),
  profileName: text("profile_name"),
  source: text("source").notNull(),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  startedAt: ts("started_at").notNull(),
  completedAt: ts("completed_at"),
}, (t) => [index("quiz_submissions_quiz_session_idx").on(t.quizId, t.sessionId), index("quiz_submissions_business_started_idx").on(t.businessId, t.startedAt)]);

export const leads = pgTable("leads", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull().default(""),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  status: text("status").notNull(),
  lastInteractionAt: ts("last_interaction_at"),
  followUpAt: ts("follow_up_at"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("leads_business_email_uq").on(t.businessId, t.email)]);

export const leadSubmissions = pgTable("lead_submissions", {
  id: text("id").primaryKey(),
  leadId: text("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  submissionId: text("submission_id").notNull().references(() => quizSubmissions.id, { onDelete: "cascade" }),
  marketingConsent: boolean("marketing_consent").notNull(),
  consentedAt: ts("consented_at"),
  consentPolicyVersion: text("consent_policy_version").notNull(),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("lead_submissions_lead_idx").on(t.leadId), index("lead_submissions_submission_idx").on(t.submissionId)]);

export const tags = pgTable("tags", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull(),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("tags_business_idx").on(t.businessId)]);

export const leadTags = pgTable("lead_tags", {
  leadId: text("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  tagId: text("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.leadId, t.tagId] })]);

export const leadNotes = pgTable("lead_notes", {
  id: text("id").primaryKey(),
  leadId: text("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [index("lead_notes_lead_idx").on(t.leadId)]);

export const publications = pgTable("publications", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  content: text("content").notNull().default(""),
  platform: text("platform").notNull(),
  visualUrl: text("visual_url"),
  contentPillar: text("content_pillar").notNull().default(""),
  objective: text("objective").notNull().default(""),
  quizId: text("quiz_id"),
  status: text("status").notNull(),
  scheduledAt: ts("scheduled_at"),
  publishedAt: ts("published_at"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [index("publications_business_idx").on(t.businessId)]);

export const aiGenerations = pgTable("ai_generations", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  type: text("type").notNull(),
  input: jsonb("input").$type<unknown>().notNull(),
  output: jsonb("output").$type<unknown>(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  status: text("status").notNull(),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("ai_generations_business_idx").on(t.businessId, t.createdAt)]);

export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  actorEmail: text("actor_email").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  targetLabel: text("target_label").notNull(),
  details: text("details").notNull().default(""),
  createdAt: ts("created_at").notNull(),
}, (t) => [index("audit_logs_created_idx").on(t.createdAt)]);

/** Réglages de la plateforme : une seule ligne (id = 1). */
export const platformSettings = pgTable("platform_settings", {
  id: integer("id").primaryKey(),
  data: jsonb("data").$type<unknown>().notNull(),
});

export const appointmentTypes = pgTable("appointment_types", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull().default(""),
  durationMin: integer("duration_min").notNull(),
  location: text("location").notNull(),
  locationDetail: text("location_detail").notNull().default(""),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("appointment_types_business_slug_uq").on(t.businessId, t.slug)]);

/** Disponibilités : une ligne par espace. */
export const bookingSettings = pgTable("booking_settings", {
  businessId: text("business_id").primaryKey().references(() => businesses.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull(),
  weekly: jsonb("weekly").$type<unknown>().notNull(),
  blockedDates: jsonb("blocked_dates").$type<string[]>().notNull(),
  minNoticeHours: integer("min_notice_hours").notNull(),
  horizonDays: integer("horizon_days").notNull(),
  updatedAt: ts("updated_at").notNull(),
});

export const appointments = pgTable("appointments", {
  id: text("id").primaryKey(),
  businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  typeId: text("type_id").notNull().references(() => appointmentTypes.id, { onDelete: "cascade" }),
  leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  status: text("status").notNull(),
  guestName: text("guest_name").notNull(),
  guestEmail: text("guest_email").notNull(),
  guestPhone: text("guest_phone").notNull().default(""),
  guestNote: text("guest_note").notNull().default(""),
  guestTimezone: text("guest_timezone").notNull(),
  cancelToken: text("cancel_token").notNull(),
  cancelledAt: ts("cancelled_at"),
  cancelledBy: text("cancelled_by"),
  createdAt: ts("created_at").notNull(),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [
  // Un même début ne peut être réservé qu'une fois (les rendez-vous annulés libèrent le créneau) : dernier rempart contre la double réservation.
  uniqueIndex("appointments_slot_uq").on(t.businessId, t.startsAt).where(sql`${t.status} <> 'cancelled'`),
  uniqueIndex("appointments_token_uq").on(t.cancelToken),
  index("appointments_business_start_idx").on(t.businessId, t.startsAt),
  index("appointments_lead_idx").on(t.leadId),
]);
