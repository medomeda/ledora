import "server-only";
import type { Db } from "@/actions/_shared";
import { decryptSecret } from "@/lib/ai/secret";
import { requireBusiness, type Ctx } from "@/server/context";
import { AppError } from "@/server/errors";
import { createLlmProvider, getAiProvider } from "@/services/ai";
import { assertAiQuota } from "@/services/ai.service";
import type { AiProvider } from "@/services/ai/types";
import type { Business } from "@/types/domain";

export interface ResolvedAi { provider: AiProvider; business: Business; ownKey: boolean }

/**
 * Choisit le modèle à utiliser pour cet espace :
 *  - le client a choisi « mon propre modèle » (clé enregistrée et activée) → son modèle, SANS limite de quota (les coûts sont chez son fournisseur) ;
 *  - sinon → le fournisseur de la plateforme, avec le quota de l'offre.
 * La clé n'est déchiffrée que le temps de la requête.
 */
export async function resolveAi(db: Db, ctx: Ctx): Promise<ResolvedAi> {
  const found = await db.read((s) => {
    const business = requireBusiness(s, ctx);
    const saved = s.aiCredentials.find((c) => c.businessId === business.id);
    const cred = saved?.active ? saved : undefined; // une clé enregistrée mais désactivée ne sert pas : le client a choisi le quota de l'offre
    if (!cred) assertAiQuota(s, ctx); // lève si le quota de l'offre est atteint
    return { business, cred };
  });
  if (!found.cred) return { provider: getAiProvider(), business: found.business, ownKey: false };
  try {
    return { provider: createLlmProvider(found.cred.vendor, decryptSecret(found.cred.keyCipher), found.cred.model), business: found.business, ownKey: true };
  } catch {
    throw new AppError("INVALID_STATE", "Votre clé d'API enregistrée n'est plus lisible. Saisissez-la de nouveau dans Paramètres.");
  }
}
