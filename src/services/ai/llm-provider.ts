import { blankConfig, blankDomain, blankOption, blankProfile, blankQuestion, blankScaleQuestion, estimateMinutes, newUid } from "@/lib/quiz/factory";
import { vendorInfo } from "@/services/ai/vendors";
import { AiProviderError, type AiProvider, type GenerateQuizInput, type ImportedQuiz, type ImportInput, type ImproveInput, type ImproveKind, type RefineInput, type RefineResult, type Tone } from "@/services/ai/types";
import type { AiVendor, QuizConfig, QuizProfile, QuizQuestion } from "@/types/domain";

/**
 * Fournisseur d'IA RÉEL : appelle le modèle de langage choisi (clé personnelle du client, ou clé de la plateforme).
 * Les appels partent du serveur ; seul le contexte de l'activité et le contenu du quiz sont transmis : AUCUNE donnée de prospect.
 * Aucune dépendance : `fetch` suffit pour les trois protocoles (Anthropic, OpenAI et compatibles, Google).
 */
export interface LlmOptions { vendor: AiVendor; apiKey: string; model: string; fetchImpl?: typeof fetch; timeoutMs?: number }

const TIMEOUT_MS = 60_000;

export class LlmProvider implements AiProvider {
  readonly name: string;
  readonly model: string;
  private readonly o: LlmOptions;

  constructor(o: LlmOptions) {
    this.o = o;
    this.name = o.vendor;
    this.model = o.model;
  }

  // ---- Transport -------------------------------------------------------------------------------------------------

  /** Envoie une consigne et renvoie le texte brut du modèle. Les erreurs sont traduites en messages lisibles ; la clé n'apparaît jamais. */
  async complete(system: string, user: string, maxTokens = 4096): Promise<string> {
    const v = vendorInfo(this.o.vendor);
    const doFetch = this.o.fetchImpl ?? fetch;
    const { url, init, read } = this.request(v.protocol, v.baseUrl, system, user, maxTokens);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.o.timeoutMs ?? TIMEOUT_MS);
    let res: Response;
    try {
      res = await doFetch(url, { ...init, signal: ctl.signal });
    } catch (err) {
      throw new AiProviderError((err as Error).name === "AbortError" ? `${v.label} met trop de temps à répondre. Réessayez.` : `${v.label} est injoignable. Vérifiez votre connexion et réessayez.`);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new AiProviderError(await this.explain(res, v.label));
    try {
      const text = read(await res.json());
      if (!text.trim()) throw new Error("vide");
      return text;
    } catch {
      throw new AiProviderError(`${v.label} a renvoyé une réponse vide ou inattendue. Réessayez ou changez de modèle.`);
    }
  }

  private request(protocol: "anthropic" | "openai" | "google", base: string, system: string, user: string, maxTokens: number) {
    const key = this.o.apiKey;
    const json = (body: unknown, headers: Record<string, string>): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
    switch (protocol) {
      case "anthropic":
        return {
          url: `${base}/messages`,
          init: json({ model: this.o.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }, { "x-api-key": key, "anthropic-version": "2023-06-01" }),
          read: (d: { content?: Array<{ type: string; text?: string }> }) => (d.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join(""),
        };
      case "openai":
        return {
          url: `${base}/chat/completions`,
          init: json({ model: this.o.model, messages: [{ role: "system", content: system }, { role: "user", content: user }] }, { Authorization: `Bearer ${key}` }),
          read: (d: { choices?: Array<{ message?: { content?: string } }> }) => d.choices?.[0]?.message?.content ?? "",
        };
      case "google":
        return {
          url: `${base}/models/${encodeURIComponent(this.o.model)}:generateContent`,
          init: json({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { maxOutputTokens: maxTokens } }, { "x-goog-api-key": key }),
          read: (d: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }) => (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
        };
    }
  }

  private async explain(res: Response, label: string): Promise<string> {
    let detail = "";
    try {
      const d = (await res.json()) as { error?: { message?: string } | string; message?: string };
      detail = typeof d.error === "string" ? d.error : (d.error?.message ?? d.message ?? "");
    } catch { /* corps non JSON */ }
    detail = detail.replace(this.o.apiKey, "•••").slice(0, 200);
    if (res.status === 401 || res.status === 403) return `${label} refuse cette clé d'API. Vérifiez qu'elle est correcte, active et autorisée.`;
    if (res.status === 404) return `Modèle « ${this.o.model} » introuvable chez ${label}. Vérifiez son nom.`;
    if (res.status === 429) return `La limite de votre compte ${label} est atteinte (requêtes ou crédit). Réessayez plus tard ou vérifiez votre facturation.`;
    if (res.status === 400) return `${label} a refusé la demande${detail ? ` : ${detail}` : ""}.`;
    return `${label} a rencontré une erreur (${res.status}). Réessayez dans un instant.`;
  }

  /** Vérifie la clé et le modèle avec une requête minimale. */
  async check(): Promise<void> {
    await this.complete("Réponds uniquement par le mot OK.", "Test de connexion.", 16);
  }

  private async json<T>(system: string, user: string, maxTokens = 6000): Promise<T> {
    const text = await this.complete(`${system}\n\nRéponds UNIQUEMENT par un objet JSON valide, sans texte autour ni balises de code.`, user, maxTokens);
    const parsed = extractJson(text);
    if (parsed === undefined) throw new AiProviderError("Le modèle n'a pas renvoyé de réponse exploitable. Réessayez.");
    return parsed as T;
  }

  // ---- Fonctions métier ----------------------------------------------------------------------------------------------

  async generateQuiz(input: GenerateQuizInput): Promise<QuizConfig> {
    const b = input.business;
    const draft = await this.json<LlmQuiz>(
      `Tu es un expert en marketing de diagnostic. Tu crées des quiz de qualification de prospects, en français, pour l'activité suivante : ${b.name} (${b.activityType}, ${b.industry}). ${b.description}${b.offers.length ? ` Offres : ${b.offers.join(" ; ")}.` : ""} Ton : ${input.tone}.
Règles : exactement ${input.questionCount} questions ; chaque question propose 3 ou 4 réponses ; 3 profils (du plus avancé au moins avancé) ; chaque réponse indique le profil qu'elle révèle (profile = indice du profil, 0 = premier) et des points de 1 à 3 (3 = la réponse la plus avancée). Aucune promesse chiffrée ni statistique inventée.
Format JSON : {"title":"…","description":"…","introduction":"…","category":"…","profiles":[{"name":"…","description":"…","resultTitle":"…","resultContent":"…","strengths":["…"],"improvementAreas":["…"],"recommendations":["…"],"tag":"…"}],"questions":[{"title":"…","answers":[{"label":"…","profile":0,"points":3}]}]}`,
      `Objectif du quiz : ${input.brief}\nCible : ${input.target || "non précisée"}`,
    );
    return buildConfig(draft, input);
  }

  async improve(input: ImproveInput): Promise<string[]> {
    const b = input.business;
    const what: Record<ImproveKind, string> = { title: "le titre d'un quiz", introduction: "l'introduction d'un quiz", question: "une question de quiz", answer: "une réponse de quiz", result: "le texte de diagnostic d'un résultat de quiz", cta: "le libellé d'un bouton d'action" };
    const out = await this.json<{ variants?: unknown }>(
      `Tu réécris ${what[input.kind]} pour ${b.name} (${b.activityType}, ${b.industry}). Ton : ${input.tone}. Propose exactement 3 variantes différentes, en français, de longueur comparable à l'original (sauf si la consigne dit autrement). Ne change pas le sens, n'invente aucun chiffre.${input.instruction ? ` Consigne : ${input.instruction}` : ""}
Format JSON : {"variants":["…","…","…"]}`,
      input.text,
      1500,
    );
    const variants = Array.isArray(out.variants) ? out.variants.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim()) : [];
    if (!variants.length) throw new AiProviderError("Le modèle n'a proposé aucune variante. Réessayez.");
    return variants.slice(0, 3);
  }

  async importQuiz(input: ImportInput): Promise<ImportedQuiz> {
    const b = input.business;
    const d = await this.json<LlmImport>(
      `Tu transformes FIDÈLEMENT un quiz existant (copié depuis un document) en données structurées, pour ${b.name} (${b.activityType}, ${b.industry}).
Règles : garde la formulation des questions et des réponses (corrige seulement les fautes évidentes) ; n'invente aucune question. S'il manque des profils de résultat, propose-en 3 cohérents et dis-le dans "notes". Si le texte n'a pas de réponses à choisir mais des affirmations à noter sur une échelle, utilise "kind":"wheel" avec des domaines (rubriques du texte).
Format quiz à profils : {"kind":"profiles","title":"…","description":"…","introduction":"…","profiles":[{"name":"…","description":"…","resultTitle":"…","resultContent":"…","strengths":[],"improvementAreas":[],"recommendations":[]}],"questions":[{"title":"…","answers":[{"label":"…","profile":0,"points":3}]}],"notes":["…"]}
Format roue : {"kind":"wheel","title":"…","introduction":"…","scale":{"min":1,"max":10},"domains":["…"],"questions":[{"title":"…","domain":0,"reversed":false}],"profiles":[{"name":"…","domain":0,"resultContent":"…"}],"notes":["…"]}`,
      input.text.slice(0, 20_000),
      8000,
    );
    const notes = strs(d.notes, 300, 10);
    if (d.kind === "wheel") return { config: buildWheel(d), warnings: notes };
    const config = buildConfig(d, { brief: "", target: "", tone: "professionnel", questionCount: d.questions?.length ?? 0, business: b });
    return { config, warnings: notes };
  }

  async refineQuiz(input: RefineInput): Promise<RefineResult> {
    const b = input.business;
    const original = toCompact(input.config);
    const out = await this.json<{ changes?: unknown; quiz?: LlmCompact }>(
      `Tu modifies un quiz de diagnostic en français selon la demande de l'utilisateur, pour ${b.name} (${b.activityType}, ${b.industry}). Ton : ${input.tone}.
Règles : conserve les identifiants (id) des éléments existants ; les nouveaux éléments n'ont PAS d'id ; ne supprime rien qui n'est pas demandé ; chaque réponse garde un profileId existant et des points de 0 à 3. Si la demande est incompréhensible ou impossible, renvoie le quiz inchangé et "changes":[].
Format JSON : {"changes":["phrase courte décrivant chaque changement"],"quiz":<le quiz complet au même format que celui reçu>}`,
      `Demande : ${input.instruction}\n\nQuiz actuel :\n${JSON.stringify(original)}`,
      8000,
    );
    const changes = Array.isArray(out.changes) ? out.changes.filter((c): c is string => typeof c === "string" && c.trim() !== "").map((c) => c.trim()) : [];
    if (!out.quiz || typeof out.quiz !== "object") throw new AiProviderError("Le modèle n'a pas renvoyé de quiz exploitable. Reformulez votre demande.");
    if (!changes.length) return { config: input.config, changes: [], hint: "Rien n'a été modifié : reformulez votre demande avec plus de précision (par exemple « ajoute une question sur l'épargne »)." };
    return { config: applyCompact(input.config, out.quiz), changes };
  }
}

// ---- Format d'échange compact avec le modèle ------------------------------------------------------------------------------

interface LlmQuiz {
  title?: string; description?: string; introduction?: string; category?: string;
  profiles?: Array<{ name?: string; description?: string; resultTitle?: string; resultContent?: string; strengths?: string[]; improvementAreas?: string[]; recommendations?: string[]; tag?: string }>;
  questions?: Array<{ title?: string; answers?: Array<{ label?: string; profile?: number; points?: number }> }>;
}

interface LlmImport extends LlmQuiz {
  kind?: "profiles" | "wheel";
  notes?: string[];
  scale?: { min?: number; max?: number };
  domains?: string[];
  questions?: Array<{ title?: string; answers?: Array<{ label?: string; profile?: number; points?: number }>; domain?: number; reversed?: boolean }>;
  profiles?: Array<{ name?: string; description?: string; resultTitle?: string; resultContent?: string; strengths?: string[]; improvementAreas?: string[]; recommendations?: string[]; tag?: string; domain?: number }>;
}

/** Roue importée → configuration complète (domaines, affirmations, un profil par domaine). */
function buildWheel(d: LlmImport): QuizConfig {
  const names = strs(d.domains, 60, 12);
  const questions = (d.questions ?? []).filter((q) => str(q.title, 300)).slice(0, 30);
  if (names.length < 1 || questions.length < 1) throw new AiProviderError("Le modèle n'a pas reconnu de questionnaire exploitable. Vérifiez le texte collé.");
  const config = blankConfig({ title: str(d.title, 120) || "Roue importée" });
  config.introduction = str(d.introduction, 1500);
  config.scoringMode = "wheel";
  const min = d.scale?.min === 0 ? 0 : 1;
  const max = d.scale?.max === 5 ? 5 : 10;
  config.wheel = { min, max, minLabel: "Pas du tout", maxLabel: "Tout à fait", pick: "weakest", lowThreshold: 40, highThreshold: 70 };
  config.domains = names.map((n) => blankDomain(n));
  const domainAt = (i: unknown) => config.domains![Number.isInteger(i) ? Math.max(0, Math.min(config.domains!.length - 1, i as number)) : 0]!.id;
  config.questions = questions.map((q) => ({ ...blankScaleQuestion(str(q.title, 300), domainAt(q.domain)), ...(q.reversed ? { reversed: true } : {}) }));
  const rawProfiles = (d.profiles ?? []).filter((p) => str(p.name, 80)).slice(0, 12);
  config.profiles = (rawProfiles.length ? rawProfiles : config.domains.map((x, i) => ({ name: `Priorité : ${x.name.toLowerCase()}`, domain: i }))).map((p, i, all) => {
    const prof = blankProfile(str(p.name, 80), all.length - i);
    prof.domainId = domainAt((p as { domain?: number }).domain ?? i);
    prof.resultTitle = prof.name;
    prof.resultContent = str((p as { resultContent?: string }).resultContent, 3000);
    return prof;
  });
  config.result.fallbackTitle = "Votre roue";
  config.estimatedMinutes = estimateMinutes(config.questions.length);
  return config;
}

interface LlmCompact {
  title?: string; description?: string; introduction?: string; objective?: string;
  profiles?: Array<{ id?: string; name?: string; description?: string; resultTitle?: string; resultContent?: string; strengths?: string[]; improvementAreas?: string[]; recommendations?: string[]; ctaLabel?: string }>;
  questions?: Array<{ id?: string; title?: string; answers?: Array<{ id?: string; label?: string; profileId?: string; points?: number }> }>;
}

const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.trim().slice(0, max) : fallback);
const strs = (v: unknown, max: number, n = 8) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, max)).filter(Boolean).slice(0, n) : []);
const pts = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v))) : 0);

/** Le premier objet JSON d'un texte (le modèle peut l'entourer de texte ou de balises de code malgré la consigne). */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try { return JSON.parse(t.slice(start, end + 1)); } catch { return undefined; }
}

/** Quiz généré → configuration complète, avec identifiants neufs et scoring par profil cohérent. */
function buildConfig(d: LlmQuiz, input: GenerateQuizInput): QuizConfig {
  const rawProfiles = (d.profiles ?? []).slice(0, 5);
  const rawQuestions = (d.questions ?? []).filter((q) => str(q.title, 300)).slice(0, 20);
  if (rawProfiles.length < 2 || rawQuestions.length < 1) throw new AiProviderError("Le modèle a renvoyé un quiz incomplet. Réessayez.");
  const brand = input.business.name || "votre coach";
  const config = blankConfig({ title: str(d.title, 120) || `Le diagnostic de ${brand}`, description: str(d.description, 500), category: str(d.category, 60) });
  config.introduction = str(d.introduction, 1500);
  config.objective = input.brief.trim().slice(0, 300);
  config.profiles = rawProfiles.map((p, i) => {
    const profile = blankProfile(str(p.name, 80) || `Profil ${i + 1}`, rawProfiles.length - i);
    profile.description = str(p.description, 300);
    profile.resultTitle = str(p.resultTitle, 160) || profile.name;
    profile.resultContent = str(p.resultContent, 3000);
    profile.strengths = strs(p.strengths, 200);
    profile.improvementAreas = strs(p.improvementAreas, 200);
    profile.recommendations = strs(p.recommendations, 200);
    profile.autoTags = strs([p.tag], 40, 1);
    profile.ctaLabel = input.business.bookingUrl ? "Réserver un appel découverte" : `Contacter ${brand}`;
    profile.ctaUrl = input.business.bookingUrl;
    return profile;
  });
  config.questions = rawQuestions.map((q) => {
    const question = blankQuestion(str(q.title, 300));
    const answers = (q.answers ?? []).filter((a) => str(a.label, 200)).slice(0, 6);
    question.options = (answers.length >= 2 ? answers : [{ label: "Oui" }, { label: "Non" }]).map((a) => {
      const opt = blankOption(str(a.label, 200));
      opt.points = Math.min(pts((a as { points?: number }).points), 3);
      const idx = Number.isInteger((a as { profile?: number }).profile) ? Math.max(0, Math.min(config.profiles.length - 1, (a as { profile: number }).profile)) : 0;
      opt.profilePoints = [{ profileId: config.profiles[idx]!.id, points: 1 }];
      return opt;
    });
    return question;
  });
  config.estimatedMinutes = estimateMinutes(config.questions.length);
  return config;
}

/** Quiz → format compact (sans images, design ni réglages de capture : le modèle n'a pas à les voir). */
function toCompact(c: QuizConfig): LlmCompact {
  return {
    title: c.title, description: c.description, introduction: c.introduction, objective: c.objective,
    profiles: c.profiles.map((p) => ({ id: p.id, name: p.name, description: p.description, resultTitle: p.resultTitle, resultContent: p.resultContent, strengths: p.strengths, improvementAreas: p.improvementAreas, recommendations: p.recommendations, ctaLabel: p.ctaLabel })),
    questions: c.questions.map((q) => ({ id: q.id, title: q.title, answers: q.options.map((o) => ({ id: o.id, label: o.label, profileId: o.profilePoints[0]?.profileId, points: o.points })) })),
  };
}

/** Proposition du modèle appliquée SUR le quiz d'origine : design, image, capture et liens sont conservés ; seul le texte et la structure changent. */
function applyCompact(original: QuizConfig, d: LlmCompact): QuizConfig {
  const next = structuredClone(original);
  next.title = str(d.title, 120, next.title) || next.title;
  next.description = str(d.description, 500, next.description);
  next.introduction = str(d.introduction, 1500, next.introduction);
  next.objective = str(d.objective, 300, next.objective);

  const oldProfiles = new Map(original.profiles.map((p) => [p.id, p]));
  const profiles: QuizProfile[] = [];
  for (const p of (d.profiles ?? []).slice(0, 8)) {
    const base = (p.id && oldProfiles.get(p.id)) || null;
    const profile: QuizProfile = base ? structuredClone(base) : { ...blankProfile(str(p.name, 80), 0), id: newUid(), ctaUrl: original.profiles[0]?.ctaUrl ?? "" };
    profile.name = str(p.name, 80, profile.name) || profile.name;
    profile.description = str(p.description, 300, profile.description);
    profile.resultTitle = str(p.resultTitle, 160, profile.resultTitle);
    profile.resultContent = str(p.resultContent, 3000, profile.resultContent);
    profile.strengths = p.strengths ? strs(p.strengths, 200) : profile.strengths;
    profile.improvementAreas = p.improvementAreas ? strs(p.improvementAreas, 200) : profile.improvementAreas;
    profile.recommendations = p.recommendations ? strs(p.recommendations, 200) : profile.recommendations;
    profile.ctaLabel = str(p.ctaLabel, 80, profile.ctaLabel);
    profiles.push(profile);
  }
  if (profiles.length >= 2) { profiles.forEach((p, i) => { p.priority = profiles.length - i; }); next.profiles = profiles; }
  const validProfile = new Set(next.profiles.map((p) => p.id));

  const oldQuestions = new Map(original.questions.map((q) => [q.id, q]));
  const questions: QuizQuestion[] = [];
  for (const q of (d.questions ?? []).slice(0, 30)) {
    if (!str(q.title, 300)) continue;
    const base = (q.id && oldQuestions.get(q.id)) || null;
    const question: QuizQuestion = base ? structuredClone(base) : blankQuestion(str(q.title, 300));
    question.title = str(q.title, 300);
    // Note sur échelle (roue) : pas de réponses à choisir ; seule l'affirmation change, son domaine est conservé.
    if (question.type === "scale") { questions.push(question); continue; }
    const oldOptions = new Map(question.options.map((o) => [o.id, o]));
    const options = (q.answers ?? []).filter((a) => str(a.label, 200)).slice(0, 8).map((a) => {
      const prev = (a.id && oldOptions.get(a.id)) || null;
      const opt = prev ? structuredClone(prev) : blankOption("");
      opt.label = str(a.label, 200);
      if (typeof a.points === "number") opt.points = Math.min(pts(a.points), 10);
      const pid = a.profileId && validProfile.has(a.profileId) ? a.profileId : undefined;
      // Les contributions d'origine (parfois plusieurs profils) ne sont remplacées que si le modèle a changé le profil visé.
      if (pid && pid !== prev?.profilePoints[0]?.profileId) opt.profilePoints = [{ profileId: pid, points: 1 }];
      else if (!prev && !pid) opt.profilePoints = [];
      return opt;
    });
    if (options.length >= 2) { question.options = options; questions.push(question); }
  }
  if (questions.length >= 1) next.questions = questions;
  next.estimatedMinutes = estimateMinutes(next.questions.length);
  return next;
}

export type { Tone };
