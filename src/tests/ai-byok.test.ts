import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, keyHint } from "@/lib/ai/secret";
import { ctxFor } from "@/server/context";
import { assertAiQuota, getCredentialView, getUsage, recordGeneration, removeCredential, saveCredential, setAiMode, setCredentialModel } from "@/services/ai.service";
import { resolveAi } from "@/server/ai-resolver";
import type { DbState } from "@/server/db/store";
import { createLlmProvider } from "@/services/ai";
import { extractJson, LlmProvider } from "@/services/ai/llm-provider";
import { AiProviderError } from "@/services/ai/types";
import { VENDORS } from "@/services/ai/vendors";
import { sanitizeConfig } from "@/services/quiz.service";
import { makeWorld, sampleConfig } from "@/tests/helpers";
import type { AiVendor } from "@/types/domain";

const business = { name: "Coach Test", activityType: "coaching", industry: "Finance", description: "Coaching financier", offers: ["Bilan"], bookingUrl: "https://cal.example/rdv" };

/** Faux fournisseur : enregistre les requêtes et renvoie la réponse voulue au format du protocole. */
function fakeFetch(vendor: AiVendor, reply: () => string | { status: number; body?: unknown }) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const protocol = VENDORS.find((v) => v.id === vendor)!.protocol;
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    const r = reply();
    if (typeof r !== "string") return new Response(JSON.stringify(r.body ?? { error: { message: "boom" } }), { status: r.status });
    const body = protocol === "anthropic" ? { content: [{ type: "text", text: r }] } : protocol === "google" ? { candidates: [{ content: { parts: [{ text: r }] } }] } : { choices: [{ message: { content: r } }] };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("IA : chiffrement des clés", () => {
  it("chiffre et déchiffre, sans jamais laisser la clé en clair", () => {
    const key = "sk-ant-api03-SECRET-0123456789abcdef";
    const c = encryptSecret(key);
    expect(c).not.toContain("SECRET");
    expect(c.startsWith("v1.")).toBe(true);
    expect(decryptSecret(c)).toBe(key);
    expect(encryptSecret(key)).not.toBe(c); // vecteur d'initialisation aléatoire
    expect(keyHint(key)).toBe("cdef");
  });

  it("détecte un texte chiffré altéré", () => {
    const c = encryptSecret("sk-abcdefghijklmnop");
    const [v, iv, tag, data] = c.split(".");
    expect(() => decryptSecret([v, iv, tag, `${data!.slice(0, -2)}AA`].join("."))).toThrow();
    expect(() => decryptSecret("n'importe quoi")).toThrow();
  });
});

describe("IA : fournisseurs de modèles", () => {
  it.each([
    ["anthropic", "https://api.anthropic.com/v1/messages", "x-api-key"],
    ["openai", "https://api.openai.com/v1/chat/completions", "Authorization"],
    ["google", "https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent", "x-goog-api-key"],
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions", "Authorization"],
    ["mistral", "https://api.mistral.ai/v1/chat/completions", "Authorization"],
    ["groq", "https://api.groq.com/openai/v1/chat/completions", "Authorization"],
  ] as const)("%s : bonne adresse, clé dans l'en-tête (jamais dans l'adresse), réponse lue", async (vendor, url, header) => {
    const f = fakeFetch(vendor, () => '{"variants":["A","B","C"]}');
    const p = createLlmProvider(vendor, "CLE-SECRETE-123456", "m1", f.impl);
    expect(await p.improve({ kind: "title", text: "Mon titre", instruction: "", tone: "professionnel", business })).toEqual(["A", "B", "C"]);
    expect(f.calls[0]!.url).toBe(url);
    expect(f.calls[0]!.url).not.toContain("CLE-SECRETE");
    expect(Object.values(f.calls[0]!.headers).some((h) => h.includes("CLE-SECRETE-123456"))).toBe(true);
    expect(header in f.calls[0]!.headers).toBe(true);
  });

  it("n'envoie que le contexte de l'activité, jamais de donnée de prospect", async () => {
    const f = fakeFetch("openai", () => '{"variants":["A"]}');
    await createLlmProvider("openai", "sk-abcdefghijkl", "gpt", f.impl).improve({ kind: "question", text: "Comment allez-vous ?", instruction: "", tone: "chaleureux", business });
    const sent = JSON.stringify(f.calls[0]!.body);
    expect(sent).toContain("Coach Test");
    expect(sent).toContain("Comment allez-vous");
    expect(sent).not.toMatch(/@|email/i);
  });

  it("traduit les erreurs du fournisseur en messages lisibles, sans révéler la clé", async () => {
    const run = (status: number, body?: unknown) => createLlmProvider("anthropic", "sk-ant-TOPSECRET99", "m", fakeFetch("anthropic", () => ({ status, body }) as never).impl).check();
    await expect(run(401)).rejects.toThrow(/refuse cette clé/);
    await expect(run(404)).rejects.toThrow(/Modèle « m » introuvable/);
    await expect(run(429)).rejects.toThrow(/limite de votre compte/);
    await expect(run(400, { error: { message: "bad sk-ant-TOPSECRET99 request" } })).rejects.toThrow(/•••/);
    await expect(run(500)).rejects.toBeInstanceOf(AiProviderError);
    const net = createLlmProvider("openai", "sk-abcdefghijkl", "m", (async () => { throw new Error("réseau"); }) as unknown as typeof fetch);
    await expect(net.check()).rejects.toThrow(/injoignable/);
  });

  it("extrait le JSON même entouré de texte ou de balises de code", () => {
    expect(extractJson('Voici : ```json\n{"a":1}\n``` ok')).toEqual({ a: 1 });
    expect(extractJson("pas de json")).toBeUndefined();
    expect(extractJson("{cassé")).toBeUndefined();
  });

  it("génère un quiz complet et cohérent à partir de la réponse du modèle", async () => {
    const reply = JSON.stringify({
      title: "Où en êtes-vous avec votre budget ?", description: "Un diagnostic rapide.", introduction: "Bienvenue.", category: "Finance",
      profiles: [{ name: "Maîtrisé", description: "d", resultTitle: "Vous maîtrisez", resultContent: "c", strengths: ["s"], improvementAreas: ["i"], recommendations: ["r"], tag: "Avancé" }, { name: "Fragile", description: "d", resultTitle: "Vous êtes fragile", resultContent: "c", strengths: [], improvementAreas: [], recommendations: [], tag: "Débutant" }],
      questions: [{ title: "Suivez-vous vos dépenses ?", answers: [{ label: "Oui", profile: 0, points: 3 }, { label: "Non", profile: 1, points: 1 }] }, { title: "Épargnez-vous ?", answers: [{ label: "Chaque mois", profile: 0, points: 3 }, { label: "Jamais", profile: 7, points: 99 }] }],
    });
    const f = fakeFetch("anthropic", () => reply);
    const cfg = await createLlmProvider("anthropic", "sk-ant-abcdefghij", "m", f.impl).generateQuiz({ brief: "Budget des salariés", target: "salariés", tone: "chaleureux", questionCount: 2, business });
    expect(cfg.title).toBe("Où en êtes-vous avec votre budget ?");
    expect(cfg.profiles).toHaveLength(2);
    expect(cfg.questions).toHaveLength(2);
    expect(cfg.profiles[0]!.ctaUrl).toBe("https://cal.example/rdv");
    const ids = new Set(cfg.profiles.map((p) => p.id));
    for (const q of cfg.questions) for (const o of q.options) { expect(o.profilePoints.every((pp) => ids.has(pp.profileId))).toBe(true); expect(o.points).toBeLessThanOrEqual(3); }
    expect(cfg.questions[1]!.options[1]!.profilePoints[0]!.profileId).toBe(cfg.profiles[1]!.id); // indice hors limites ramené au dernier profil
    expect(sanitizeConfig(cfg).questions).toHaveLength(2);
  });

  it("refuse un quiz incomplet et une réponse inexploitable", async () => {
    const bad = (text: string) => createLlmProvider("openai", "sk-abcdefghijkl", "m", fakeFetch("openai", () => text).impl).generateQuiz({ brief: "x", target: "", tone: "expert", questionCount: 3, business });
    await expect(bad('{"title":"t","profiles":[],"questions":[]}')).rejects.toThrow(/incomplet/);
    await expect(bad("désolé, je ne peux pas")).rejects.toThrow(/exploitable/);
  });

  it("ajuste un quiz en conservant design, image, capture et identifiants", async () => {
    const original = sampleConfig(3);
    original.design = { themeId: "ocean" };
    original.coverImage = "data:image/png;base64,AAAA";
    const q0 = original.questions[0]!;
    const proposal = {
      changes: ["Question 1 reformulée", "Une question ajoutée"],
      quiz: {
        title: "Nouveau titre", description: original.description, introduction: original.introduction, objective: original.objective,
        profiles: original.profiles.map((p) => ({ id: p.id, name: p.name, description: p.description, resultTitle: p.resultTitle, resultContent: p.resultContent, strengths: p.strengths, improvementAreas: p.improvementAreas, recommendations: p.recommendations, ctaLabel: p.ctaLabel })),
        questions: [
          { id: q0.id, title: "Question reformulée ?", answers: q0.options.map((o) => ({ id: o.id, label: o.label, profileId: o.profilePoints[0]?.profileId, points: o.points })) },
          ...original.questions.slice(1).map((q) => ({ id: q.id, title: q.title, answers: q.options.map((o) => ({ id: o.id, label: o.label, profileId: o.profilePoints[0]?.profileId, points: o.points })) })),
          { title: "Épargnez-vous régulièrement ?", answers: [{ label: "Oui", profileId: original.profiles[0]!.id, points: 3 }, { label: "Non", profileId: original.profiles[2]!.id, points: 1 }] },
        ],
      },
    };
    const f = fakeFetch("google", () => JSON.stringify(proposal));
    const res = await createLlmProvider("google", "AIzaabcdefghij", "gemini-2.5-flash", f.impl).refineQuiz({ config: original, instruction: "ajoute une question sur l'épargne", tone: "professionnel", business });
    expect(res.changes).toHaveLength(2);
    expect(res.config.title).toBe("Nouveau titre");
    expect(res.config.questions).toHaveLength(4);
    expect(res.config.questions[0]!.id).toBe(q0.id);
    expect(res.config.questions[0]!.options[0]!.profilePoints).toEqual(q0.options[0]!.profilePoints);
    expect(res.config.design).toEqual({ themeId: "ocean" });
    expect(res.config.coverImage).toBe("data:image/png;base64,AAAA");
    expect(res.config.capture).toEqual(original.capture);
    expect(res.config.estimatedMinutes).toBeGreaterThan(0);
    // L'image de couverture n'est JAMAIS envoyée au modèle.
    expect(JSON.stringify(f.calls[0]!.body)).not.toContain("base64");
  });

  it("ne modifie rien quand le modèle ne comprend pas la demande", async () => {
    const original = sampleConfig(3);
    const res = await createLlmProvider("openai", "sk-abcdefghijkl", "m", fakeFetch("openai", () => JSON.stringify({ changes: [], quiz: {} })).impl).refineQuiz({ config: original, instruction: "blabla", tone: "professionnel", business });
    expect(res.changes).toEqual([]);
    expect(res.config).toBe(original);
    expect(res.hint).toBeTruthy();
  });

  it("interrompt un appel trop long", async () => {
    const slow = ((_u: string, init: RequestInit) => new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" }))))) as unknown as typeof fetch;
    await expect(new LlmProvider({ vendor: "openai", apiKey: "sk-abcdefghijkl", model: "m", fetchImpl: slow, timeoutMs: 20 }).check()).rejects.toThrow(/trop de temps/);
  });
});

describe("IA : clé personnelle et quota", () => {
  it("enregistre la clé chiffrée, n'expose que son empreinte, change de modèle et la supprime", () => {
    const w = makeWorld();
    const ctx = ctxFor(w.user.id);
    expect(getCredentialView(w.s, ctx)).toBeNull();
    const cipher = encryptSecret("sk-ant-0123456789abcd");
    const view = saveCredential(w.s, ctx, { vendor: "anthropic", model: "claude-sonnet-5-5", keyCipher: cipher, keyHint: "abcd" });
    expect(view).toEqual(expect.objectContaining({ vendor: "anthropic", keyHint: "abcd" }));
    expect(JSON.stringify(view)).not.toContain("sk-ant");
    expect(JSON.stringify(view)).not.toContain(cipher);
    setCredentialModel(w.s, ctx, "claude-haiku-5-5");
    expect(w.s.aiCredentials[0]!.model).toBe("claude-haiku-5-5");
    saveCredential(w.s, ctx, { vendor: "openai", model: "gpt-4o-mini", keyCipher: cipher, keyHint: "wxyz" }); // remplace
    expect(w.s.aiCredentials).toHaveLength(1);
    removeCredential(w.s, ctx);
    expect(getCredentialView(w.s, ctx)).toBeNull();
    expect(() => setCredentialModel(w.s, ctx, "x")).toThrow();
  });

  it("les générations avec la clé personnelle ne comptent pas dans le quota de l'offre", () => {
    const w = makeWorld();
    const ctx = ctxFor(w.user.id);
    const limit = getUsage(w.s, w.business, ctx.now).limit!;
    for (let i = 0; i < limit; i++) recordGeneration(w.s, ctx, { type: "improve", input: {}, output: [], provider: "mock", model: "m", status: "success" });
    expect(() => assertAiQuota(w.s, ctx)).toThrow(/limite/);
    for (let i = 0; i < 5; i++) recordGeneration(w.s, ctx, { type: "improve", input: {}, output: [], provider: "openai", model: "m", status: "success", ownKey: true });
    expect(getUsage(w.s, w.business, ctx.now).used).toBe(limit); // inchangé par les 5 générations « clé personnelle »
  });
});

describe("IA : libre choix entre le modèle de la plateforme et le sien", () => {
  const fakeDb = (s: DbState) => ({ read: async <R>(fn: (x: Readonly<DbState>) => R) => fn(s), tx: async <R>(fn: (x: DbState) => R) => fn(s), txv: async (fn: (x: DbState) => unknown) => void fn(s) });

  it("« mon propre modèle » exige une clé enregistrée ; le choix ne l'efface jamais", () => {
    const w = makeWorld();
    const ctx = ctxFor(w.user.id);
    expect(() => setAiMode(w.s, ctx, "own")).toThrow(/clé d'API/);
    setAiMode(w.s, ctx, "platform"); // sans clé : sans effet
    saveCredential(w.s, ctx, { vendor: "openai", model: "gpt-4o-mini", keyCipher: encryptSecret("sk-abcdefghijkl"), keyHint: "ijkl" });
    expect(getCredentialView(w.s, ctx)!.active).toBe(true); // une clé qu'on vient de saisir est utilisée tout de suite
    setAiMode(w.s, ctx, "platform");
    expect(getCredentialView(w.s, ctx)).toMatchObject({ active: false, keyHint: "ijkl" }); // clé conservée
    setAiMode(w.s, ctx, "own");
    expect(getCredentialView(w.s, ctx)!.active).toBe(true);
  });

  it("choisit le bon modèle à chaque requête et applique le quota seulement au modèle de la plateforme", async () => {
    const w = makeWorld();
    const ctx = ctxFor(w.user.id);
    const db = fakeDb(w.s);
    // Sans clé : plateforme (simulée), avec quota.
    const a = await resolveAi(db, ctx);
    expect(a).toMatchObject({ ownKey: false });
    expect(a.provider.name).toBe("mock");
    // Quota épuisé : la plateforme refuse…
    const limit = getUsage(w.s, w.business, ctx.now).limit!;
    for (let i = 0; i < limit; i++) recordGeneration(w.s, ctx, { type: "improve", input: {}, output: [], provider: "mock", model: "m", status: "success" });
    await expect(resolveAi(db, ctx)).rejects.toThrow(/propre clé/);
    // …mais avec sa clé activée, plus de limite : c'est le modèle du client qui répond.
    saveCredential(w.s, ctx, { vendor: "anthropic", model: "claude-haiku-5-5", keyCipher: encryptSecret("sk-ant-abcdefghij"), keyHint: "ghij" });
    const own = await resolveAi(db, ctx);
    expect(own).toMatchObject({ ownKey: true });
    expect(own.provider).toMatchObject({ name: "anthropic", model: "claude-haiku-5-5" });
    // Retour volontaire au quota : la clé reste enregistrée mais n'est plus utilisée, et le quota s'applique de nouveau.
    setAiMode(w.s, ctx, "platform");
    await expect(resolveAi(db, ctx)).rejects.toThrow(/limite/);
    expect(w.s.aiCredentials).toHaveLength(1);
  });

  it("signale une clé illisible (secret changé) au lieu de planter", async () => {
    const w = makeWorld();
    const ctx = ctxFor(w.user.id);
    saveCredential(w.s, ctx, { vendor: "openai", model: "m", keyCipher: "v1.abc.def.ghi", keyHint: "zzzz" });
    await expect(resolveAi(fakeDb(w.s), ctx)).rejects.toThrow(/plus lisible/);
  });
});

describe("IA : import d'un quiz collé", () => {
  it("avec un vrai modèle : quiz à profils et roue par domaines, notes transmises à l'utilisateur", async () => {
    const profiles = JSON.stringify({ kind: "profiles", title: "Quel investisseur êtes-vous ?", introduction: "Test", profiles: [{ name: "Audacieux", resultContent: "a" }, { name: "Prudent", resultContent: "b" }], questions: [{ title: "Bourse en baisse ?", answers: [{ label: "J'achète", profile: 0, points: 3 }, { label: "Je vends", profile: 1, points: 1 }] }], notes: ["Profils proposés par l'IA"] });
    const r = await createLlmProvider("openai", "sk-abcdefghijkl", "m", fakeFetch("openai", () => profiles).impl).importQuiz({ text: "1. Bourse en baisse ?\n- J'achète\n- Je vends", business });
    expect(r.config.questions[0]!.options.map((o) => o.label)).toEqual(["J'achète", "Je vends"]);
    expect(r.config.profiles.map((p) => p.name)).toEqual(["Audacieux", "Prudent"]);
    expect(r.warnings).toEqual(["Profils proposés par l'IA"]);

    const wheel = JSON.stringify({ kind: "wheel", title: "Roue", scale: { min: 1, max: 5 }, domains: ["Finances", "Santé"], questions: [{ title: "Je suis serein", domain: 0 }, { title: "Je suis fatigué", domain: 1, reversed: true }], profiles: [{ name: "Priorité finances", domain: 0 }, { name: "Priorité santé", domain: 1 }] });
    const w = await createLlmProvider("anthropic", "sk-ant-abcdefghij", "m", fakeFetch("anthropic", () => wheel).impl).importQuiz({ text: "Finances :\nJe suis serein\nSanté :\nJe suis fatigué", business });
    expect(w.config.scoringMode).toBe("wheel");
    expect(w.config.wheel).toMatchObject({ min: 1, max: 5 });
    expect(w.config.questions.map((q) => [q.type, q.domainId === w.config.domains![q.reversed ? 1 : 0]!.id, !!q.reversed])).toEqual([["scale", true, false], ["scale", true, true]]);
    expect(w.config.profiles.map((p) => p.domainId)).toEqual(w.config.domains!.map((d) => d.id));
  });

  it("sans vrai modèle : la lecture par règles prend le relais, et explique l'échec", async () => {
    const { MockAiProvider } = await import("@/services/ai/mock-provider");
    const r = await new MockAiProvider().importQuiz({ text: "Mon test\n1. Aimez-vous lire ?\n- Oui\n- Non", business });
    expect(r.config.questions).toHaveLength(1);
    expect(r.config.profiles[0]!.ctaUrl).toBe(business.bookingUrl);
    await expect(new MockAiProvider().importQuiz({ text: "rien à voir ici", business })).rejects.toBeInstanceOf(AiProviderError);
  });
});
