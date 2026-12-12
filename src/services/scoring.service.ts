import type { QuizConfig, QuizProfile, QuizQuestion, SubmissionAnswer, WheelConfig, WheelDomain } from "@/types/domain";

/**
 * Moteur de scoring (PRD §6.5 C/D, §10.2). Fonctions pures : exécutées côté serveur pour le résultat officiel
 * (le navigateur n'envoie que des identifiants de réponses, jamais de score) et réutilisées par l'aperçu.
 */
export interface ScoringResult {
  answers: SubmissionAnswer[];
  totalScore: number;
  maxScore: number;
  profileId: string | null;
  /** Points cumulés par profil (scoring par profil). */
  profileScores: Record<string, number>;
  /** Roue par domaines : score de chaque domaine, en pourcentage (0 à 100). */
  domainScores?: Record<string, number>;
}

// ---- Roue par domaines --------------------------------------------------------------------------------------------

export const DEFAULT_WHEEL: WheelConfig = { min: 1, max: 10, minLabel: "Pas du tout", maxLabel: "Tout à fait", pick: "weakest", lowThreshold: 40, highThreshold: 70 };
export const wheelOf = (config: Pick<QuizConfig, "wheel">): WheelConfig => ({ ...DEFAULT_WHEEL, ...(config.wheel ?? {}) });

export type WheelZone = "low" | "neutral" | "high";
export const zoneOf = (score: number, w: WheelConfig): WheelZone => (score < w.lowThreshold ? "low" : score >= w.highThreshold ? "high" : "neutral");

/** Domaine retenu : le plus faible (ou le plus fort) ; à égalité, le premier de la liste. Les domaines sans question sont ignorés. */
export function pickDomain(domains: WheelDomain[], scores: Record<string, number>, pick: WheelConfig["pick"]): WheelDomain | null {
  let best: WheelDomain | null = null;
  for (const d of domains) {
    const v = scores[d.id];
    if (v === undefined) continue;
    if (!best || (pick === "weakest" ? v < scores[best.id]! : v > scores[best.id]!)) best = d;
  }
  return best;
}

/** Scores par domaine (moyenne des notes, ramenée à un pourcentage de l'échelle). */
export function domainScoresOf(config: QuizConfig, answers: SubmissionAnswer[]): Record<string, number> {
  const w = wheelOf(config);
  const span = Math.max(1, w.max - w.min);
  const sums: Record<string, { total: number; n: number }> = {};
  for (const a of answers) {
    const q = config.questions.find((x) => x.id === a.questionId);
    if (!q || q.type !== "scale" || !q.domainId || a.value === undefined) continue;
    const acc = (sums[q.domainId] ??= { total: 0, n: 0 });
    acc.total += a.scoreAwarded;
    acc.n++;
  }
  return Object.fromEntries(Object.entries(sums).map(([id, { total, n }]) => [id, Math.round(((total / n - w.min) / span) * 100)]));
}

export type AnswerInput = Record<string, string[]>;

export class ScoringError extends Error {
  constructor(
    message: string,
    public readonly questionId?: string,
  ) {
    super(message);
  }
}

/** Score maximal atteignable à une question (réponse unique : la meilleure ; multiple : somme des points positifs). */
export function questionMaxScore(q: QuizQuestion, wheel: WheelConfig = DEFAULT_WHEEL): number {
  if (q.type === "scale") return wheel.max;
  const points = q.options.map((o) => o.points);
  if (points.length === 0) return 0;
  return q.type === "multiple" ? points.filter((p) => p > 0).reduce((a, b) => a + b, 0) : Math.max(0, ...points);
}

export function quizMaxScore(config: QuizConfig): number {
  const w = wheelOf(config);
  return config.questions.reduce((sum, q) => sum + questionMaxScore(q, w), 0);
}

/** Départage les profils : points (mode profils) ou plage (mode plages), puis priorité, puis ordre de définition. */
export function pickProfile(config: QuizConfig, totalScore: number, profileScores: Record<string, number>): QuizProfile | null {
  const profiles = config.profiles;
  if (profiles.length === 0) return null;
  if (config.scoringMode === "ranges") {
    const matches = profiles.filter((p) => p.scoreRange && totalScore >= p.scoreRange.min && totalScore <= p.scoreRange.max);
    return matches.sort((a, b) => b.priority - a.priority)[0] ?? null;
  }
  let best: QuizProfile | null = null;
  let bestScore = -Infinity;
  for (const p of profiles) {
    const score = profileScores[p.id] ?? 0;
    if (score > bestScore || (score === bestScore && best && p.priority > best.priority)) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Valide les réponses (appartenance des options, cardinalité, questions obligatoires) puis calcule le résultat.
 * Lève `ScoringError` si les réponses sont incohérentes avec la configuration.
 */
export function computeResult(config: QuizConfig, input: AnswerInput): ScoringResult {
  const known = new Set(config.questions.map((q) => q.id));
  for (const qid of Object.keys(input)) if (!known.has(qid)) throw new ScoringError("Réponse à une question inconnue.", qid);

  const answers: SubmissionAnswer[] = [];
  const profileScores: Record<string, number> = {};
  let totalScore = 0;

  const w = wheelOf(config);
  for (const q of config.questions) {
    if (q.type === "scale") {
      // Échelle : une seule valeur, transmise comme texte (« 7 ») ; elle doit être un entier compris dans l'échelle.
      const raw = (input[q.id] ?? [])[0];
      if (raw === undefined || raw === "") {
        if (q.isRequired) throw new ScoringError("Une question obligatoire n'a pas de réponse.", q.id);
        continue;
      }
      const value = Number(raw);
      if (!Number.isInteger(value) || value < w.min || value > w.max) throw new ScoringError("Note hors de l'échelle.", q.id);
      const awarded = q.reversed ? w.min + w.max - value : value;
      totalScore += awarded;
      answers.push({ questionId: q.id, optionIds: [], scoreAwarded: awarded, value });
      continue;
    }
    const selected = [...new Set(input[q.id] ?? [])];
    if (selected.length === 0) {
      if (q.isRequired) throw new ScoringError("Une question obligatoire n'a pas de réponse.", q.id);
      continue;
    }
    if (q.type === "single" && selected.length > 1) throw new ScoringError("Une seule réponse est autorisée.", q.id);
    let awarded = 0;
    for (const oid of selected) {
      const option = q.options.find((o) => o.id === oid);
      if (!option) throw new ScoringError("Réponse inconnue pour cette question.", q.id);
      awarded += option.points;
      for (const pp of option.profilePoints) profileScores[pp.profileId] = (profileScores[pp.profileId] ?? 0) + pp.points;
    }
    totalScore += awarded;
    answers.push({ questionId: q.id, optionIds: selected, scoreAwarded: awarded });
  }

  if (config.scoringMode === "wheel") {
    const domainScores = domainScoresOf(config, answers);
    const domain = pickDomain(config.domains ?? [], domainScores, w.pick);
    const profile = domain ? [...config.profiles].filter((p) => p.domainId === domain.id).sort((a, b) => b.priority - a.priority)[0] : undefined;
    return { answers, totalScore, maxScore: quizMaxScore(config), profileId: profile?.id ?? null, profileScores, domainScores };
  }
  const profile = pickProfile(config, totalScore, profileScores);
  return { answers, totalScore, maxScore: quizMaxScore(config), profileId: profile?.id ?? null, profileScores };
}

/**
 * Points maximum que chaque profil peut recevoir sur l'ensemble du quiz (réponse unique : la meilleure ;
 * choix multiple : somme des contributions positives). Sert au contrôle d'équilibre du créateur.
 */
export function profilePotential(config: QuizConfig): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(config.profiles.map((p) => [p.id, 0]));
  for (const q of config.questions) {
    for (const p of config.profiles) {
      const pts = q.options.map((o) => o.profilePoints.find((x) => x.profileId === p.id)?.points ?? 0);
      out[p.id]! += q.type === "multiple" ? pts.filter((v) => v > 0).reduce((a, b) => a + b, 0) : Math.max(0, ...pts);
    }
  }
  return out;
}

/** Trous et chevauchements des plages de score (mode « plages »), pour l'éditeur visuel. */
export function rangeCoverage(config: QuizConfig): { max: number; gaps: Array<[number, number]>; overlaps: Array<[number, number]> } {
  const max = quizMaxScore(config);
  const ranges = config.profiles.flatMap((p) => (p.scoreRange && p.scoreRange.min <= p.scoreRange.max ? [p.scoreRange] : []));
  const gaps: Array<[number, number]> = [];
  const overlaps: Array<[number, number]> = [];
  const push = (list: Array<[number, number]>, s: number) => {
    const last = list[list.length - 1];
    if (last && last[1] === s - 1) last[1] = s;
    else list.push([s, s]);
  };
  for (let s = 0; s <= max; s++) {
    const n = ranges.filter((r) => s >= r.min && s <= r.max).length;
    if (n === 0) push(gaps, s);
    if (n > 1) push(overlaps, s);
  }
  return { max, gaps, overlaps };
}

export interface PublishIssue {
  /** Étape du créateur concernée : « result » désigne l'étape Résultats. */
  step: "general" | "questions" | "profiles" | "capture" | "result";
  message: string;
}

/** Contrôles avant publication (PRD §6.5 H). Une liste vide signifie « publiable ». */
export function validateForPublish(config: QuizConfig): PublishIssue[] {
  const issues: PublishIssue[] = [];
  const add = (step: PublishIssue["step"], message: string) => issues.push({ step, message });

  if (!config.title.trim()) add("general", "Le titre du quiz est obligatoire.");
  if (!config.introduction.trim() && !config.description.trim()) add("general", "Ajoutez une description ou une introduction.");

  if (config.questions.length === 0) add("questions", "Ajoutez au moins une question.");
  config.questions.forEach((q, i) => {
    const n = i + 1;
    if (!q.title.trim()) add("questions", `La question ${n} n'a pas d'intitulé.`);
    if (q.type === "scale") {
      if (config.scoringMode !== "wheel") add("questions", `La question ${n} est une note sur échelle : elle n'est utilisée qu'avec la roue par domaines (mode de calcul, étape Profils).`);
      else if (!q.domainId || !(config.domains ?? []).some((d) => d.id === q.domainId)) add("questions", `La question ${n} n'est rattachée à aucun domaine.`);
      return;
    }
    if (q.options.length < 2) add("questions", `La question ${n} doit proposer au moins 2 réponses.`);
    if (q.options.some((o) => !o.label.trim())) add("questions", `La question ${n} contient une réponse vide.`);
  });

  if (config.profiles.length === 0) {
    add("profiles", "Définissez au moins un profil de résultat.");
  } else {
    config.profiles.forEach((p) => {
      if (!p.name.trim()) add("profiles", "Un profil n'a pas de nom.");
      if (!p.resultContent.trim()) add("result", `Le profil « ${p.name || "sans nom"} » n'a pas de texte de diagnostic.`);
      if (p.ctaUrl.trim() && !/^https?:\/\//i.test(p.ctaUrl.trim())) add("result", `Le lien du bouton d'action du profil « ${p.name || "sans nom"} » doit commencer par http:// ou https://.`);
    });
    if (config.scoringMode === "wheel") {
      const domains = config.domains ?? [];
      const w = wheelOf(config);
      if (domains.length < 2) add("profiles", "La roue doit compter au moins 2 domaines (idéalement 4 à 8).");
      if (domains.some((d) => !d.name.trim())) add("profiles", "Un domaine de la roue n'a pas de nom.");
      if (!(w.min < w.max)) add("questions", "L'échelle de notes est invalide (le minimum doit être inférieur au maximum).");
      if (!(w.lowThreshold < w.highThreshold)) add("profiles", "Le seuil « zone faible » doit être inférieur au seuil « zone forte ».");
      if (config.questions.some((q) => q.type !== "scale")) add("questions", "Avec la roue par domaines, toutes les questions doivent être des notes sur échelle.");
      for (const d of domains) if (!config.questions.some((q) => q.type === "scale" && q.domainId === d.id)) add("questions", `Aucune question ne mesure le domaine « ${d.name || "sans nom"} ».`);
      for (const p of config.profiles) if (!p.domainId || !domains.some((d) => d.id === p.domainId)) add("profiles", `Le profil « ${p.name || "sans nom"} » n'est associé à aucun domaine.`);
      const orphan = domains.filter((d) => !config.profiles.some((p) => p.domainId === d.id));
      if (orphan.length && !config.result.fallbackContent.trim()) add("result", `Aucun profil pour ${orphan.length > 1 ? "les domaines" : "le domaine"} « ${orphan.map((d) => d.name).join(" », « ")} » : associez-lui un profil ou rédigez un résultat par défaut.`);
    } else if (config.scoringMode === "profiles") {
      const contributing = new Set(config.questions.flatMap((q) => q.options.flatMap((o) => o.profilePoints.filter((pp) => pp.points > 0).map((pp) => pp.profileId))));
      for (const p of config.profiles) if (!contributing.has(p.id)) add("questions", `Aucune réponse ne rapporte de points au profil « ${p.name || "sans nom"} » : il ne pourra jamais être obtenu.`);
    } else {
      const max = quizMaxScore(config);
      const ranged = config.profiles.filter((p) => p.scoreRange);
      if (ranged.length !== config.profiles.length) add("result", "Chaque profil doit avoir une plage de score.");
      for (const p of ranged) if (p.scoreRange!.min > p.scoreRange!.max) add("result", `La plage du profil « ${p.name} » est invalide (minimum supérieur au maximum).`);
      // Couverture : chaque score entier possible entre 0 et le maximum doit mener à un profil.
      for (let s = 0; s <= max; s++) {
        if (!ranged.some((p) => s >= p.scoreRange!.min && s <= p.scoreRange!.max)) {
          add("result", `Le score ${s} n'est couvert par aucune plage (les scores vont de 0 à ${max}).`);
          break;
        }
      }
    }
  }

  const c = config.capture;
  if (c.required && c.consentLabel.trim() === "") add("capture", "Le texte du consentement marketing est obligatoire lorsque la collecte est activée.");
  if (c.privacyUrl.trim() && !/^https?:\/\//i.test(c.privacyUrl.trim())) add("capture", "Le lien vers la politique de confidentialité doit commencer par http:// ou https://.");
  return issues;
}

/** Ce que voit le participant sur la page de résultat. */
export interface ResultView {
  profile: Pick<QuizProfile, "name" | "description" | "strengths" | "improvementAreas" | "recommendations" | "ctaLabel" | "ctaUrl"> | null;
  title: string;
  content: string;
  totalScore: number;
  maxScore: number;
  showScore: boolean;
  /** Roue par domaines : chaque domaine avec son score (%) et sa zone. */
  wheel?: Array<{ id: string; name: string; color?: string; score: number; zone: WheelZone }>;
}

export function buildResultView(config: QuizConfig, result: Pick<ScoringResult, "profileId" | "totalScore" | "maxScore" | "domainScores">): ResultView {
  const profile = config.profiles.find((p) => p.id === result.profileId) ?? null;
  return {
    profile: profile ? { name: profile.name, description: profile.description, strengths: profile.strengths, improvementAreas: profile.improvementAreas, recommendations: profile.recommendations, ctaLabel: profile.ctaLabel, ctaUrl: profile.ctaUrl } : null,
    title: profile ? profile.resultTitle || profile.name : config.result.fallbackTitle,
    content: profile ? profile.resultContent : config.result.fallbackContent,
    totalScore: result.totalScore,
    maxScore: result.maxScore,
    showScore: config.scoringMode !== "wheel" && config.result.showScore && result.maxScore > 0,
    ...(config.scoringMode === "wheel" && result.domainScores
      ? { wheel: (config.domains ?? []).filter((d) => result.domainScores![d.id] !== undefined).map((d) => ({ id: d.id, name: d.name, color: d.color, score: result.domainScores![d.id]!, zone: zoneOf(result.domainScores![d.id]!, wheelOf(config)) })) }
      : {}),
  };
}
