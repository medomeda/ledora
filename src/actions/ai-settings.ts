"use server";
import { revalidatePath } from "next/cache";
import { authed, rateLimit, type ActionResult } from "@/actions/_shared";
import "@/server/bootstrap";
import { getFeatures } from "@/lib/features";
import { encryptSecret, keyHint } from "@/lib/ai/secret";
import { aiCredentialSchema, aiModeSchema, aiModelSchema } from "@/lib/validations";
import { AppError } from "@/server/errors";
import { createLlmProvider } from "@/services/ai";
import * as ai from "@/services/ai.service";
import { AiProviderError } from "@/services/ai/types";

const off = { ok: false, error: "L'assistance IA est désactivée." } as const;

/**
 * Enregistre la clé d'API personnelle : elle est d'abord TESTÉE auprès du fournisseur (une clé fausse ne peut pas être
 * enregistrée), puis chiffrée. Elle n'est jamais renvoyée au navigateur.
 */
export async function saveAiKeyAction(raw: unknown): Promise<ActionResult<ai.AiCredentialView>> {
  if (!getFeatures().ai) return off;
  const res = await authed(aiCredentialSchema, raw, async (input, ctx, user, db) => {
    if (!rateLimit(`ai-key:${user.id}`, 6, 10 * 60_000)) throw new AppError("RATE_LIMIT", "Trop de tentatives. Réessayez dans quelques minutes.");
    try {
      await createLlmProvider(input.vendor, input.apiKey, input.model).check();
    } catch (err) {
      if (err instanceof AiProviderError) throw new AppError("INVALID_STATE", err.message);
      throw err;
    }
    const keyCipher = encryptSecret(input.apiKey);
    return db.tx((s) => ai.saveCredential(s, ctx, { vendor: input.vendor, model: input.model, keyCipher, keyHint: keyHint(input.apiKey) }));
  });
  if (res.ok) revalidatePath("/settings");
  return res;
}

export async function setAiModelAction(raw: unknown): Promise<ActionResult> {
  if (!getFeatures().ai) return off;
  const res = await authed(aiModelSchema, raw, (input, ctx, _u, db) => db.txv((s) => ai.setCredentialModel(s, ctx, input.model)));
  if (res.ok) revalidatePath("/settings");
  return res;
}

export async function removeAiKeyAction(): Promise<ActionResult> {
  if (!getFeatures().ai) return off;
  const res = await authed(aiModelSchema.partial(), {}, (_i, ctx, _u, db) => db.txv((s) => ai.removeCredential(s, ctx)));
  if (res.ok) revalidatePath("/settings");
  return res;
}


/** Choix libre : le quota inclus dans l'offre, ou son propre modèle (clé déjà enregistrée). Aucune clé n'est effacée. */
export async function setAiModeAction(raw: unknown): Promise<ActionResult> {
  if (!getFeatures().ai) return off;
  const res = await authed(aiModeSchema, raw, (input, ctx, _u, db) => db.txv((s) => ai.setAiMode(s, ctx, input.mode)));
  if (res.ok) revalidatePath("/settings");
  return res;
}
