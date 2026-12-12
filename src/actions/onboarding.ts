"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authed, type ActionResult } from "@/actions/_shared";
import "@/server/bootstrap";
import { getFeatures } from "@/lib/features";
import { wheelStarter } from "@/lib/quiz/factory";
import { resolveAi } from "@/server/ai-resolver";
import { requireBusiness } from "@/server/context";
import { AppError } from "@/server/errors";
import * as ai from "@/services/ai.service";
import { AiProviderError } from "@/services/ai/types";
import { createQuiz, publishQuiz, sanitizeConfig } from "@/services/quiz.service";
import type { QuizConfig } from "@/types/domain";

const firstQuizSchema = z.object({ mode: z.enum(["ai", "wheel"]), brief: z.string().trim().max(1000).optional() });

/**
 * Parcours d'accueil, étape 2 : le premier quiz en une minute (proposé par l'IA à partir d'une phrase, ou roue de vie prête à
 * l'emploi), aussitôt PUBLIÉ pour que le coach puisse le passer lui-même à l'étape suivante. Il peut le dépublier, le modifier
 * ou le supprimer ensuite. Si le quiz n'est pas publiable en l'état, il reste en brouillon et le coach est envoyé au créateur.
 */
export async function createFirstQuizAction(raw: unknown): Promise<ActionResult<{ quizId: string; published: boolean }>> {
  return authed(firstQuizSchema, raw, async (input, ctx, _u, db) => {
    let config: QuizConfig;
    if (input.mode === "wheel" || !getFeatures().ai) {
      config = wheelStarter({ title: "Votre roue de l'équilibre", description: "En 3 minutes, découvrez vos zones fortes et celles à renforcer." });
    } else {
      if (!input.brief || input.brief.length < 10) throw new AppError("VALIDATION", "Décrivez votre objectif en une phrase.", { brief: "Une phrase suffit." });
      const { provider, business, ownKey } = await resolveAi(db, ctx);
      try {
        config = sanitizeConfig(await provider.generateQuiz({ brief: input.brief, target: "", tone: "chaleureux", questionCount: 5, business: ai.businessContext(business) }));
      } catch (err) {
        if (err instanceof AiProviderError) throw new AppError("INVALID_STATE", err.message);
        throw err;
      }
      await db.tx((s) => ai.recordGeneration(s, ctx, { type: "quiz", input: { brief: input.brief, onboarding: true }, output: config, provider: provider.name, model: provider.model, status: "success", ownKey }));
    }
    return db.tx((s) => {
      const business = requireBusiness(s, ctx);
      const cfg = config;
      for (const p of cfg.profiles) p.ctaUrl ||= business.bookingUrl;
      const quiz = createQuiz(s, ctx, { title: cfg.title, config: cfg });
      try { publishQuiz(s, ctx, quiz.id); return { quizId: quiz.id, published: true }; } catch { return { quizId: quiz.id, published: false }; }
    });
  });
}

/** Étape 3 : le prospect que le coach vient de créer en passant son propre quiz (la preuve que tout fonctionne). */
export async function firstLeadAction(raw: unknown): Promise<ActionResult<{ leadId: string; name: string; email: string; profileName: string | null; answers: number } | null>> {
  const res = await authed(z.object({ quizId: z.string().min(1).max(64) }), raw, (input, ctx, _u, db) => db.read((s) => {
    const business = requireBusiness(s, ctx);
    const sub = s.quizSubmissions.filter((x) => x.quizId === input.quizId && x.businessId === business.id && x.status === "completed" && x.leadId).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0];
    const lead = sub && s.leads.find((l) => l.id === sub.leadId);
    return lead ? { leadId: lead.id, name: `${lead.firstName} ${lead.lastName}`.trim(), email: lead.email, profileName: sub!.profileName, answers: sub!.answers.length } : null;
  }));
  if (res.ok) revalidatePath("/crm");
  return res;
}
