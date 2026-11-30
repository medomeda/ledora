import { LlmProvider } from "@/services/ai/llm-provider";
import { MockAiProvider } from "@/services/ai/mock-provider";
import { VENDOR_IDS, vendorInfo } from "@/services/ai/vendors";
import type { AiProvider } from "@/services/ai/types";
import type { AiVendor } from "@/types/domain";

/**
 * Fournisseur d'IA de la PLATEFORME (quota inclus dans les offres), piloté par l'environnement :
 *  - AI_PROVIDER=mock (défaut) : simulation, sans clé ni coût ;
 *  - AI_PROVIDER=anthropic | openai | google | mistral | groq | openrouter avec AI_API_KEY (et AI_MODEL, facultatif) : modèle réel.
 * Un client peut aussi utiliser SA PROPRE clé (Paramètres) : voir server/ai-resolver.ts.
 */
export function getAiProvider(): AiProvider {
  const name = process.env.AI_PROVIDER ?? "mock";
  if (name === "mock") return new MockAiProvider();
  if ((VENDOR_IDS as string[]).includes(name)) {
    const key = process.env.AI_API_KEY;
    if (!key) throw new Error(`AI_API_KEY est obligatoire avec AI_PROVIDER=${name}.`);
    return createLlmProvider(name as AiVendor, key, process.env.AI_MODEL || vendorInfo(name as AiVendor).defaultModel);
  }
  throw new Error(`Fournisseur d'IA inconnu : « ${name} ». Valeurs possibles : mock, ${VENDOR_IDS.join(", ")}.`);
}

export const createLlmProvider = (vendor: AiVendor, apiKey: string, model: string, fetchImpl?: typeof fetch): LlmProvider => new LlmProvider({ vendor, apiKey, model, fetchImpl });
