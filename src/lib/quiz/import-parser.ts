import { blankConfig, blankDomain, blankOption, blankProfile, blankQuestion, blankScaleQuestion, estimateMinutes } from "@/lib/quiz/factory";
import type { QuizConfig } from "@/types/domain";

/**
 * Import d'un quiz collé en texte (Word, Google Forms, PDF copié…), SANS modèle d'IA : règles de lecture tolérantes.
 * Reconnaît : un titre, des questions (numérotées ou terminées par « ? »), des réponses (tirets, puces, « a) », « A. »…),
 * des points éventuels (« (3 pts) », « [2] »), des profils (« Profil A : … », « Majorité de B : … », « Résultat 1 : … »),
 * et des questionnaires à noter sans réponses (rubriques « Finances : » → roue par domaines).
 * Le résultat est un BROUILLON proposé à l'utilisateur, avec la liste de ce qu'il faut vérifier.
 */
export interface ImportResult {
  config: QuizConfig;
  /** Ce que l'utilisateur doit vérifier ou compléter (profils créés par défaut, réponses sans profil…). */
  warnings: string[];
}

const QUESTION_NUM = /^\s*(?:q(?:uestion)?\s*)?(\d{1,2})\s*[.):\-–]\s*(.+)$/i;
const ANSWER = /^\s*(?:[-•*–—▪◦·]|[a-hA-H][.)]|\([a-hA-H]\)|[□☐○◯●]|\[\s?\])\s*(.+)$/;
const LETTER = /^\s*\(?([a-hA-H])[.)]\s+/;
const PROFILE = /^\s*(?:profil|résultat|resultat|majorité|majorite|si vous avez (?:une )?majorité)\b\s*(?:de\s+)?(?:des\s+)?(?:réponses?\s+)?([a-hA-H1-8])?\s*[:.)\-–—]?\s*(.*)$/i;
const POINTS = /\s*[([]\s*([+-]?\d{1,3})\s*(?:pts?|points?)?\s*[)\]]\s*$|\s+[=→:-]+\s*([+-]?\d{1,3})\s*(?:pts?|points?)\s*$/i;
const HEADING = /^\s*([^?]{2,50}?)\s*:\s*$/;
const SCALE_HINT = /(?:de|sur)\s+(0|1)\s*(?:à|a|-)\s*(5|10)\b|échelle|note\s+de\s+\d/i;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

interface RawQuestion { title: string; section: string | null; answers: Array<{ label: string; letter: string | null; points: number | null }> }
interface RawProfile { key: string | null; name: string; content: string[] }

export function parseQuizText(text: string): ImportResult {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/\t/g, " ")).filter((l) => l.trim() !== "");
  const warnings: string[] = [];
  let title = "";
  const intro: string[] = [];
  let section: string | null = null;
  const questions: RawQuestion[] = [];
  const profiles: RawProfile[] = [];
  let inProfiles = false;

  // La première ligne est le titre, même si elle se termine par « ? », sauf si elle est numérotée ou suivie de réponses.
  if (lines[0] && !QUESTION_NUM.test(lines[0]) && !ANSWER.test(lines[0]) && !(lines[1] && ANSWER.test(lines[1])) && !PROFILE.test(lines[0])) title = clean(lines.shift()!).slice(0, 120);

  for (const raw of lines) {
    const line = clean(raw);
    const prof = PROFILE.exec(line);
    if (prof && (prof[2] ?? "").length > 0 && !/\?$/.test(line)) {
      inProfiles = true;
      const rest = clean(prof[2]!);
      const [name, ...more] = rest.split(/\s+[—–-]\s+|\s*:\s+|\.\s+/);
      profiles.push({ key: prof[1]?.toUpperCase() ?? null, name: clean(name ?? rest).slice(0, 80), content: more.length ? [more.join(". ")] : [] });
      continue;
    }
    if (inProfiles) { profiles[profiles.length - 1]!.content.push(line); continue; }

    const ans = ANSWER.exec(raw);
    const current = questions[questions.length - 1];
    if (ans && current) {
      let label = clean(ans[1]!);
      const pm = POINTS.exec(label);
      const points = pm ? Number(pm[1] ?? pm[2]) : null;
      if (pm) label = clean(label.slice(0, pm.index));
      const letter = LETTER.exec(raw)?.[1]?.toUpperCase() ?? null;
      if (label) current.answers.push({ label: label.slice(0, 200), letter, points });
      continue;
    }
    const num = QUESTION_NUM.exec(line);
    if (num || /\?\s*$/.test(line)) {
      questions.push({ title: clean(num ? num[2]! : line).slice(0, 300), section, answers: [] });
      continue;
    }
    const head = HEADING.exec(line);
    if (head && line.length <= 52) { section = clean(head[1]!); continue; }
    // Ligne libre : titre (la première), sinon introduction — ou affirmation à noter si l'on est dans une rubrique.
    if (!title && questions.length === 0) { title = line.slice(0, 120); continue; }
    if (section && questions.length > 0 && current && current.answers.length === 0 && current.section === section) { questions.push({ title: line.slice(0, 300), section, answers: [] }); continue; }
    if (section && line.length <= 200) { questions.push({ title: line.slice(0, 300), section, answers: [] }); continue; }
    if (questions.length === 0) intro.push(line);
  }

  if (questions.length === 0) throw new Error("Aucune question n'a été reconnue. Numérotez vos questions (1., 2.…) ou terminez-les par « ? », et mettez une réponse par ligne précédée d'un tiret.");

  const scaleQuiz = questions.every((q) => q.answers.length === 0);
  const config = blankConfig({ title: title || "Quiz importé" });
  config.introduction = clean(intro.join(" ")).slice(0, 1500);
  config.description = config.introduction.slice(0, 160);
  if (scaleQuiz) return { config: asWheel(config, questions, text, warnings), warnings };

  // Profils : ceux du texte, sinon trois profils à compléter.
  const named = profiles.filter((p) => p.name);
  if (named.length >= 2) {
    config.profiles = named.slice(0, 8).map((p, i) => {
      const prof = blankProfile(p.name, named.length - i);
      prof.resultTitle = p.name;
      prof.resultContent = clean(p.content.join(" ")).slice(0, 3000);
      return prof;
    });
    if (config.profiles.some((p) => !p.resultContent)) warnings.push("Certains profils n'ont pas de texte de diagnostic : complétez-les à l'étape Résultats.");
  } else {
    config.profiles = ["Profil A", "Profil B", "Profil C"].map((n, i) => blankProfile(n, 3 - i));
    warnings.push("Aucun profil n'a été trouvé dans le texte : trois profils à renommer ont été créés (étape Profils), et leurs diagnostics sont à rédiger (étape Résultats).");
  }
  const byKey = new Map(named.map((p, i) => [p.key, i] as const));
  let unmapped = 0;
  config.questions = questions.map((rq) => {
    const q = blankQuestion(rq.title);
    const answers = rq.answers.slice(0, 12);
    q.options = answers.map((a, i) => {
      const o = blankOption(a.label);
      o.points = a.points ?? Math.max(0, answers.length - i);
      // Profil indiqué : par la lettre (« majorité de B ») si les profils sont lettrés, sinon par la position de la réponse.
      const idx = a.letter && byKey.has(a.letter) ? byKey.get(a.letter)! : i < config.profiles.length ? i : -1;
      if (idx >= 0) o.profilePoints = [{ profileId: config.profiles[idx]!.id, points: 1 }];
      else unmapped++;
      return o;
    });
    if (q.options.length < 2) warnings.push(`La question « ${rq.title.slice(0, 60)} » a moins de 2 réponses : complétez-la.`);
    return q;
  });
  if (unmapped > 0) warnings.push(`${unmapped} réponse(s) n'indiquent aucun profil : reliez-les à l'étape Questions.`);
  if (!questions.some((q) => q.answers.some((a) => a.points !== null))) warnings.push("Points attribués automatiquement (la première réponse vaut le plus) : vérifiez-les si vous affichez le score.");
  config.estimatedMinutes = estimateMinutes(config.questions.length);
  return { config, warnings };
}

/** Questionnaire à noter (pas de réponses) : roue par domaines, un domaine par rubrique du texte. */
function asWheel(config: QuizConfig, questions: RawQuestion[], text: string, warnings: string[]): QuizConfig {
  const m = /(?:de|sur)\s+(0|1)\s*(?:à|a|-)\s*(5|10)\b/i.exec(text);
  config.scoringMode = "wheel";
  config.wheel = { min: m ? Number(m[1]) : 1, max: m ? Number(m[2]) : 10, minLabel: "Pas du tout", maxLabel: "Tout à fait", pick: "weakest", lowThreshold: 40, highThreshold: 70 };
  const names = [...new Set(questions.map((q) => q.section ?? "Général"))];
  config.domains = names.slice(0, 12).map((n) => blankDomain(n));
  config.questions = questions.slice(0, 30).map((q) => blankScaleQuestion(q.title, config.domains!.find((d) => d.name === (q.section ?? "Général"))?.id ?? config.domains![0]!.id));
  config.profiles = config.domains.map((d, i) => { const p = blankProfile(`Priorité : ${d.name.toLowerCase()}`, config.domains!.length - i); p.domainId = d.id; p.resultTitle = p.name; return p; });
  config.result.fallbackTitle = "Votre roue";
  config.estimatedMinutes = estimateMinutes(config.questions.length);
  warnings.push(`Questionnaire à noter détecté : roue par domaines de ${config.wheel.min} à ${config.wheel.max}${SCALE_HINT.test(text) ? "" : " (échelle par défaut, modifiable)"}.`);
  if (config.domains.length < 2) warnings.push("Un seul domaine reconnu : regroupez vos affirmations en rubriques (« Finances : », « Santé : »…) ou créez les domaines à l'étape Profils.");
  warnings.push("Un profil par domaine a été créé : rédigez leurs diagnostics à l'étape Résultats.");
  return config;
}
