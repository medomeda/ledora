import { describe, expect, it } from "vitest";
import { blankConfig, blankDomain, blankProfile, blankScaleQuestion } from "@/lib/quiz/factory";
import { ctxFor } from "@/server/context";
import { getLead } from "@/services/lead.service";
import { completeQuiz, startQuiz, trackVisit } from "@/services/public.service";
import { createQuiz, publishQuiz, sanitizeConfig } from "@/services/quiz.service";
import { buildResultView, computeResult, DEFAULT_WHEEL, pickDomain, quizMaxScore, ScoringError, validateForPublish, zoneOf } from "@/services/scoring.service";
import { makeWorld } from "@/tests/helpers";
import type { QuizConfig } from "@/types/domain";

/** Roue de l'équilibre : 3 domaines, 2 questions chacun (une inversée), un profil par domaine. */
function wheelConfig(pick: "weakest" | "strongest" = "weakest"): QuizConfig {
  const c = blankConfig({ title: "Votre roue de l'équilibre", description: "Faites le point sur votre équilibre de vie." });
  c.scoringMode = "wheel";
  c.wheel = { ...DEFAULT_WHEEL, pick };
  const [fin, san, rel] = [blankDomain("Finances"), blankDomain("Santé"), blankDomain("Relations")];
  c.domains = [fin, san, rel];
  c.questions = [
    blankScaleQuestion("Je suis serein avec mon budget", fin.id),
    { ...blankScaleQuestion("Je m'inquiète pour mes fins de mois", fin.id), reversed: true },
    blankScaleQuestion("Je dors bien", san.id),
    blankScaleQuestion("Je fais du sport", san.id),
    blankScaleQuestion("Je me sens entouré", rel.id),
    blankScaleQuestion("Je vois mes amis", rel.id),
  ];
  c.profiles = c.domains.map((d, i) => ({ ...blankProfile(`Priorité : ${d.name}`, 3 - i), domainId: d.id, resultContent: `Travaillez vos ${d.name.toLowerCase()}.` }));
  return c;
}
const answersOf = (c: QuizConfig, values: number[]) => Object.fromEntries(c.questions.map((q, i) => [q.id, [String(values[i])]]));

describe("roue par domaines : calcul", () => {
  it("calcule le score de chaque domaine en pourcentage, inverse les questions « à l'envers » et retient le domaine le plus faible", () => {
    const c = wheelConfig();
    // Finances : 4 et (inversée) 9 → 4 et 2 → moyenne 3 → (3-1)/9 = 22 % ; Santé : 8,8 → 78 % ; Relations : 6,5 → 50 %.
    const r = computeResult(c, answersOf(c, [4, 9, 8, 8, 6, 5]));
    const [fin, san, rel] = c.domains!;
    expect(r.domainScores).toEqual({ [fin!.id]: 22, [san!.id]: 78, [rel!.id]: 50 });
    expect(r.profileId).toBe(c.profiles[0]!.id); // Finances, la plus faible
    expect(r.answers[1]).toMatchObject({ value: 9, scoreAwarded: 2, optionIds: [] });
    expect(r.maxScore).toBe(60);
    expect(quizMaxScore(c)).toBe(60);
  });

  it("retient le domaine le plus fort si le coach le choisit, et départage à égalité par l'ordre des domaines", () => {
    const c = wheelConfig("strongest");
    expect(computeResult(c, answersOf(c, [4, 9, 8, 8, 6, 5])).profileId).toBe(c.profiles[1]!.id); // Santé
    const d = c.domains!;
    expect(pickDomain(d, { [d[0]!.id]: 50, [d[1]!.id]: 50 }, "weakest")!.id).toBe(d[0]!.id);
    expect(pickDomain(d, {}, "weakest")).toBeNull();
  });

  it("classe les domaines en zones faible / neutre / forte selon les seuils", () => {
    expect([zoneOf(10, DEFAULT_WHEEL), zoneOf(40, DEFAULT_WHEEL), zoneOf(69, DEFAULT_WHEEL), zoneOf(70, DEFAULT_WHEEL)]).toEqual(["low", "neutral", "neutral", "high"]);
    const c = wheelConfig();
    const r = computeResult(c, answersOf(c, [4, 9, 8, 8, 6, 5]));
    const view = buildResultView(c, r);
    expect(view.wheel!.map((w) => [w.name, w.zone])).toEqual([["Finances", "low"], ["Santé", "high"], ["Relations", "neutral"]]);
    expect(view.showScore).toBe(false);
    expect(view.title).toBe("Priorité : Finances");
  });

  it("refuse une note hors échelle ou non entière, et une question obligatoire sans note", () => {
    const c = wheelConfig();
    const ok = answersOf(c, [4, 9, 8, 8, 6, 5]);
    expect(() => computeResult(c, { ...ok, [c.questions[0]!.id]: ["11"] })).toThrow(ScoringError);
    expect(() => computeResult(c, { ...ok, [c.questions[0]!.id]: ["0"] })).toThrow(/hors de l'échelle/);
    expect(() => computeResult(c, { ...ok, [c.questions[0]!.id]: ["4.5"] })).toThrow();
    expect(() => computeResult(c, { ...ok, [c.questions[0]!.id]: ["abc"] })).toThrow();
    const { [c.questions[2]!.id]: _omit, ...missing } = ok;
    expect(() => computeResult(c, missing)).toThrow(/obligatoire/);
  });

  it("sans profil pour le domaine retenu, le résultat par défaut s'affiche", () => {
    const c = wheelConfig();
    c.profiles = c.profiles.slice(1); // plus de profil « Finances »
    c.result.fallbackTitle = "Votre bilan";
    const r = computeResult(c, answersOf(c, [4, 9, 8, 8, 6, 5]));
    expect(r.profileId).toBeNull();
    expect(buildResultView(c, r).title).toBe("Votre bilan");
  });
});

describe("roue par domaines : contrôles avant publication", () => {
  const msgs = (c: QuizConfig) => validateForPublish(c).map((i) => i.message).join(" | ");

  it("accepte une roue complète", () => {
    const c = wheelConfig();
    expect(msgs(c)).not.toMatch(/domaine|échelle|seuil/);
  });

  it("signale domaines manquants, questions sans domaine, domaines non mesurés et profils non reliés", () => {
    const c = wheelConfig();
    c.questions[0]!.domainId = undefined;
    c.questions = c.questions.filter((q) => q.domainId !== c.domains![2]!.id);
    c.profiles[1]!.domainId = undefined;
    c.wheel = { ...DEFAULT_WHEEL, lowThreshold: 80, highThreshold: 60 };
    const m = msgs(c);
    expect(m).toMatch(/question 1 n'est rattachée à aucun domaine/);
    expect(m).toMatch(/Aucune question ne mesure le domaine « Relations »/);
    expect(m).toMatch(/profil « Priorité : Santé » n'est associé à aucun domaine/);
    expect(m).toMatch(/seuil/);
    const one = wheelConfig();
    one.domains = one.domains!.slice(0, 1);
    expect(msgs(one)).toMatch(/au moins 2 domaines/);
  });

  it("une question à échelle hors du mode roue est signalée", () => {
    const c = wheelConfig();
    c.scoringMode = "profiles";
    expect(msgs(c)).toMatch(/n'est utilisée qu'avec la roue/);
  });

  it("le nettoyage retire les rattachements à un domaine supprimé", () => {
    const c = wheelConfig();
    c.domains = c.domains!.slice(1);
    const clean = sanitizeConfig(c);
    expect(clean.questions[0]!.domainId).toBeUndefined();
    expect(clean.profiles[0]!.domainId).toBeUndefined();
    expect(clean.questions[2]!.domainId).toBeDefined();
  });
});

describe("roue par domaines : parcours public et CRM", () => {
  it("enregistre les scores par domaine et le profil, visibles dans la fiche prospect", () => {
    const w = makeWorld();
    const cfg = wheelConfig();
    cfg.profiles.forEach((p) => (p.resultContent ||= "x"));
    const quiz = createQuiz(w.s, w.ctx, { title: cfg.title, config: cfg });
    publishQuiz(w.s, w.ctx, quiz.id);
    const sid = "session-roue-0000001";
    trackVisit(w.s, quiz.slug, sid, {});
    startQuiz(w.s, quiz.slug, sid, {});
    const done = completeQuiz(w.s, quiz.slug, sid, answersOf(cfg, [4, 9, 8, 8, 6, 5]), { firstName: "Awa", lastName: "", email: "awa@example.com", phone: "", marketingConsent: true });
    expect(done.result.wheel).toHaveLength(3);
    expect(done.result.title).toBe("Priorité : Finances");
    const sub = w.s.quizSubmissions.find((x) => x.sessionId === sid)!;
    expect(Object.values(sub.domainScores!)).toEqual([22, 78, 50]);
    const lead = getLead(w.s, ctxFor(w.user.id), w.s.leads[0]!.id);
    expect(lead.participations[0]!.wheel!.map((d) => d.score)).toEqual([22, 78, 50]);
    expect(lead.participations[0]!.answers[1]!.choices).toEqual(["9 / 10 (question inversée)"]);
  });
});
