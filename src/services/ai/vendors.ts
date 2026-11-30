import type { AiVendor } from "@/types/domain";

/** Fournisseurs de modèles proposés aux clients (liste fermée : on n'appelle jamais une adresse saisie par l'utilisateur). */
export interface VendorInfo {
  id: AiVendor;
  label: string;
  /** Protocole : API native ou compatible « chat completions » d'OpenAI. */
  protocol: "anthropic" | "openai" | "google";
  baseUrl: string;
  defaultModel: string;
  /** Suggestions affichées dans le champ « modèle » (le client peut saisir un autre nom de modèle). */
  models: string[];
  /** Où le client obtient sa clé. */
  keyUrl: string;
  /** Début habituel d'une clé (contrôle de saisie grossier, jamais bloquant pour les formats inconnus). */
  keyPrefix?: string;
}

export const VENDORS: VendorInfo[] = [
  { id: "anthropic", label: "Anthropic (Claude)", protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1", defaultModel: "claude-sonnet-5-5", models: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"], keyUrl: "https://console.anthropic.com/settings/keys", keyPrefix: "sk-ant-" },
  { id: "openai", label: "OpenAI (GPT)", protocol: "openai", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini", models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"], keyUrl: "https://platform.openai.com/api-keys", keyPrefix: "sk-" },
  { id: "google", label: "Google (Gemini)", protocol: "google", baseUrl: "https://generativelanguage.googleapis.com/v1beta", defaultModel: "gemini-2.5-flash", models: ["gemini-2.5-flash", "gemini-2.5-pro"], keyUrl: "https://aistudio.google.com/apikey", keyPrefix: "AIza" },
  { id: "mistral", label: "Mistral AI", protocol: "openai", baseUrl: "https://api.mistral.ai/v1", defaultModel: "mistral-small-latest", models: ["mistral-small-latest", "mistral-large-latest"], keyUrl: "https://console.mistral.ai/api-keys" },
  { id: "groq", label: "Groq", protocol: "openai", baseUrl: "https://api.groq.com/openai/v1", defaultModel: "llama-3.3-70b-versatile", models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"], keyUrl: "https://console.groq.com/keys", keyPrefix: "gsk_" },
  { id: "openrouter", label: "OpenRouter (tous les modèles)", protocol: "openai", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-4o-mini", models: ["openai/gpt-4o-mini", "anthropic/claude-sonnet-5-5", "google/gemini-2.5-flash", "mistralai/mistral-small"], keyUrl: "https://openrouter.ai/keys", keyPrefix: "sk-or-" },
];

export const vendorInfo = (id: AiVendor): VendorInfo => VENDORS.find((v) => v.id === id)!;
export const VENDOR_IDS = VENDORS.map((v) => v.id) as [AiVendor, ...AiVendor[]];
