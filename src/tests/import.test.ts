import { describe, expect, it } from "vitest";
import { parseQuizText } from "@/lib/quiz/import-parser";
import { validateForPublish } from "@/services/scoring.service";

const PROFILES_QUIZ = `Quel type d'entrepreneur êtes-vous ?
Découvrez votre profil en 5 minutes.

1. Comment prenez-vous vos décisions ?
a) Vite, à l'instinct (3 pts)
b) Après avoir consulté mon entourage (2 pts)
c) Je repousse souvent (1 pt)

2. Face à un échec, vous…
- rebondissez immédiatement
- prenez le temps d'analyser
- doutez de vous

Profil A : Le Fonceur — Vous avancez vite et sans peur.
Profil B : Le Stratège — Vous réfléchissez avant d'agir.
Profil C : L'Hésitant — Vous avez besoin d'être rassuré.`;

describe("import d'un quiz collé en texte (sans IA)", () => {
  it("reconnaît titre, introduction, questions, réponses, points et profils", () => {
    const { config, warnings } = parseQuizText(PROFILES_QUIZ);
    expect(config.title).toBe("Quel type d'entrepreneur êtes-vous ?");
    expect(config.introduction).toBe("Découvrez votre profil en 5 minutes.");
    expect(config.questions.map((q) => q.title)).toEqual(["Comment prenez-vous vos décisions ?", "Face à un échec, vous…"]);
    expect(config.questions[0]!.options.map((o) => [o.label, o.points])).toEqual([["Vite, à l'instinct", 3], ["Après avoir consulté mon entourage", 2], ["Je repousse souvent", 1]]);
    expect(config.profiles.map((p) => p.name)).toEqual(["Le Fonceur", "Le Stratège", "L'Hésitant"]);
    expect(config.profiles[0]!.resultContent).toContain("Vous avancez vite");
    // « a) » → profil A, « b) » → profil B ; réponses à tiret → par position.
    expect(config.questions[0]!.options[1]!.profilePoints[0]!.profileId).toBe(config.profiles[1]!.id);
    expect(config.questions[1]!.options[2]!.profilePoints[0]!.profileId).toBe(config.profiles[2]!.id);
    expect(warnings.join(" ")).not.toMatch(/Aucun profil/);
    expect(validateForPublish(config).filter((i) => i.step === "questions")).toEqual([]);
  });

  it("crée des profils à compléter quand le texte n'en contient pas", () => {
    const { config, warnings } = parseQuizText("Mon quiz\nQuestion 1 : Aimez-vous lire ?\n- Oui\n- Parfois\n- Non");
    expect(config.profiles.map((p) => p.name)).toEqual(["Profil A", "Profil B", "Profil C"]);
    expect(warnings.join(" ")).toMatch(/Aucun profil/);
    expect(warnings.join(" ")).toMatch(/Points attribués automatiquement/);
  });

  it("transforme un questionnaire à noter, rangé par rubriques, en roue par domaines", () => {
    const text = `Roue de vie
Notez chaque affirmation de 1 à 10.
Finances :
Je suis serein avec mon budget
J'épargne chaque mois
Santé :
Je dors bien
Je fais du sport`;
    const { config, warnings } = parseQuizText(text);
    expect(config.scoringMode).toBe("wheel");
    expect(config.wheel).toMatchObject({ min: 1, max: 10 });
    expect(config.domains!.map((d) => d.name)).toEqual(["Finances", "Santé"]);
    expect(config.questions.map((q) => [q.type, q.title])).toEqual([["scale", "Je suis serein avec mon budget"], ["scale", "J'épargne chaque mois"], ["scale", "Je dors bien"], ["scale", "Je fais du sport"]]);
    expect(config.questions[3]!.domainId).toBe(config.domains![1]!.id);
    expect(config.profiles.every((p) => p.domainId)).toBe(true);
    expect(warnings.join(" ")).toMatch(/roue par domaines de 1 à 10/);
  });

  it("explique quoi faire quand rien n'est reconnu", () => {
    expect(() => parseQuizText("Bonjour\nCeci n'est pas un quiz")).toThrow(/Aucune question/);
  });
});
