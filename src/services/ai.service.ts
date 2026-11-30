import { planDef } from "@/lib/constants/plans";
import { isoNow, requireBusiness, type Ctx } from "@/server/context";
import type { DbState } from "@/server/db/store";
import { invalidState, notFound, quotaExceeded } from "@/server/errors";
import { newId } from "@/server/ids";
import { createQuiz, sanitizeConfig } from "@/services/quiz.service";
import type { BusinessContext } from "@/services/ai/types";
import type { AiCredential, AiGeneration, AiGenerationType, AiVendor, Business, Quiz, QuizConfig } from "@/types/domain";

/** Orchestration IA (quotas, historique, adoption d'une proposition). Le fournisseur est appelé par l'action, hors transaction. */

export function businessContext(b: Business): BusinessContext {
  return { name: b.name, activityType: b.activityType, industry: b.industry, description: b.description, offers: b.offers, bookingUrl: b.bookingUrl };
}

export interface AiUsage {
  used: number;
  limit: number | null;
}

export function getUsage(s: Readonly<DbState>, business: Business, now: Date): AiUsage {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const used = s.aiGenerations.filter((g) => g.businessId === business.id && g.createdAt >= start && g.status === "success" && !g.ownKey).length; // les générations avec la clé personnelle ne comptent pas
  return { used, limit: planDef(s, business.plan).maxMonthlyAiGenerations };
}

/** À appeler AVANT de solliciter le fournisseur. */
export function assertAiQuota(s: Readonly<DbState>, ctx: Ctx): Business {
  const business = requireBusiness(s, ctx);
  const usage = getUsage(s, business, ctx.now);
  if (usage.limit !== null && usage.used >= usage.limit) throw quotaExceeded(`Vous avez atteint la limite de ${usage.limit} générations IA incluses dans votre offre ce mois-ci. Vous pouvez continuer avec votre propre clé d'API (Paramètres → Intelligence artificielle) ou attendre le 1er du mois.`);
  return business;
}

export function recordGeneration(s: DbState, ctx: Ctx, entry: { type: AiGenerationType; input: Record<string, unknown>; output: unknown; provider: string; model: string; status: "success" | "error"; ownKey?: boolean }): AiGeneration {
  const business = requireBusiness(s, ctx);
  const gen: AiGeneration = { id: newId(), businessId: business.id, userId: ctx.userId, createdAt: isoNow(ctx), ...entry, ownKey: entry.ownKey ?? false };
  s.aiGenerations.push(gen);
  return gen;
}

export function listGenerations(s: Readonly<DbState>, ctx: Ctx, limit = 10): AiGeneration[] {
  const business = requireBusiness(s, ctx);
  return s.aiGenerations.filter((g) => g.businessId === business.id && g.type === "quiz").sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** « L'IA propose, l'utilisateur valide » : l'adoption crée un BROUILLON, jamais un quiz publié. */
export function adoptGeneration(s: DbState, ctx: Ctx, generationId: string): Quiz {
  const business = requireBusiness(s, ctx);
  const gen = s.aiGenerations.find((g) => g.id === generationId);
  if (!gen || gen.businessId !== business.id || gen.type !== "quiz" || gen.status !== "success") throw notFound("Génération introuvable.");
  const config = sanitizeConfig(gen.output as QuizConfig);
  return createQuiz(s, ctx, { title: config.title, config });
}

// ---- Clé d'API personnelle ---------------------------------------------------------------------------------------

/** Ce que l'interface a le droit de voir : jamais la clé, seulement de quoi la reconnaître. */
export interface AiCredentialView { vendor: AiVendor; model: string; keyHint: string; active: boolean; updatedAt: string }

export function getCredentialView(s: Readonly<DbState>, ctx: Ctx): AiCredentialView | null {
  const business = requireBusiness(s, ctx);
  const c = s.aiCredentials.find((x) => x.businessId === business.id);
  return c ? { vendor: c.vendor, model: c.model, keyHint: c.keyHint, active: c.active, updatedAt: c.updatedAt } : null;
}

/** Le service reçoit la clé DÉJÀ chiffrée (voir lib/ai/secret.ts) : il ne manipule jamais la clé en clair. */
export function saveCredential(s: DbState, ctx: Ctx, input: { vendor: AiVendor; model: string; keyCipher: string; keyHint: string }): AiCredentialView {
  const business = requireBusiness(s, ctx);
  const at = isoNow(ctx);
  const existing = s.aiCredentials.find((x) => x.businessId === business.id);
  const next: AiCredential = { businessId: business.id, vendor: input.vendor, model: input.model, keyCipher: input.keyCipher, keyHint: input.keyHint, active: true, createdAt: existing?.createdAt ?? at, updatedAt: at }; // une clé qu'on vient de saisir est utilisée tout de suite
  if (existing) Object.assign(existing, next); else s.aiCredentials.push(next);
  return { vendor: next.vendor, model: next.model, keyHint: next.keyHint, active: true, updatedAt: at };
}

/** Choix libre du modèle : « platform » = quota de l'offre ; « own » = sa propre clé (qui doit déjà être enregistrée). La clé n'est jamais effacée par ce choix. */
export function setAiMode(s: DbState, ctx: Ctx, mode: "platform" | "own"): void {
  const business = requireBusiness(s, ctx);
  const c = s.aiCredentials.find((x) => x.businessId === business.id);
  if (mode === "own" && !c) throw invalidState("Enregistrez d'abord votre clé d'API pour utiliser votre propre modèle.");
  if (c) { c.active = mode === "own"; c.updatedAt = isoNow(ctx); }
}

/** Change seulement le modèle, en gardant la clé enregistrée. */
export function setCredentialModel(s: DbState, ctx: Ctx, model: string): void {
  const business = requireBusiness(s, ctx);
  const c = s.aiCredentials.find((x) => x.businessId === business.id);
  if (!c) throw notFound("Aucune clé enregistrée.");
  c.model = model;
  c.updatedAt = isoNow(ctx);
}

export function removeCredential(s: DbState, ctx: Ctx): void {
  const business = requireBusiness(s, ctx);
  s.aiCredentials = s.aiCredentials.filter((x) => x.businessId !== business.id);
}
