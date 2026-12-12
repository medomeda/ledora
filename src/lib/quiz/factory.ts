import type { QuizConfig, QuizOption, QuizProfile, QuizQuestion, WheelDomain } from "@/types/domain";

/** Fabriques de la configuration d'un quiz — utilisables côté client (créateur) comme côté serveur. */
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
export const newUid = uid;

export function blankOption(label = ""): QuizOption {
  return { id: uid(), label, description: "", imageUrl: null, points: 0, profilePoints: [] };
}

export function blankQuestion(title = ""): QuizQuestion {
  return { id: uid(), title, description: "", type: "single", isRequired: true, options: [blankOption(), blankOption(), blankOption()] };
}

/** Question « note sur une échelle » (roue par domaines) : pas de réponses à choisir, une note de l'échelle. */
export function blankScaleQuestion(title = "", domainId?: string): QuizQuestion {
  return { id: uid(), title, description: "", type: "scale", isRequired: true, options: [], ...(domainId ? { domainId } : {}) };
}

export function blankDomain(name = ""): WheelDomain {
  return { id: uid(), name };
}

export function blankProfile(name = "", priority = 0): QuizProfile {
  return { id: uid(), name, description: "", resultTitle: "", resultContent: "", strengths: [], improvementAreas: [], recommendations: [], ctaLabel: "Réserver un appel découverte", ctaUrl: "", priority, autoTags: [], scoreRange: null };
}

export function blankConfig(init: Partial<Pick<QuizConfig, "title" | "description" | "category">> = {}): QuizConfig {
  return {
    title: init.title ?? "",
    description: init.description ?? "",
    introduction: "",
    objective: "",
    category: init.category ?? "",
    coverImage: null,
    estimatedMinutes: 3,
    questions: [],
    scoringMode: "profiles",
    profiles: [],
    capture: {
      position: "after",
      required: true,
      title: "Où doit-on envoyer votre résultat ?",
      message: "Renseignez vos coordonnées pour découvrir votre diagnostic personnalisé.",
      askLastName: true,
      askPhone: false,
      phoneRequired: false,
      consentLabel: "J'accepte de recevoir des conseils et des offres par email. Je peux me désinscrire à tout moment.",
      privacyUrl: "",
    },
    result: { showScore: true, fallbackTitle: "Merci d'avoir participé !", fallbackContent: "Votre diagnostic est prêt. Contactez-nous pour en discuter." },
    startLabel: "Commencer le diagnostic",
  };
}

/** Durée estimée : ~20 s par question, minimum 1 minute. */
export const estimateMinutes = (questionCount: number) => Math.max(1, Math.round((questionCount * 20) / 60));

/**
 * Point de départ d'une roue par domaines (« roue de vie ») : 6 domaines, 2 affirmations chacun, un profil par domaine avec un
 * diagnostic de base. Le coach renomme les domaines, réécrit les affirmations et les textes selon son métier.
 */
export function wheelStarter(init: Partial<Pick<QuizConfig, "title" | "description" | "category">> = {}): QuizConfig {
  const config = blankConfig(init);
  config.scoringMode = "wheel";
  config.wheel = { min: 1, max: 10, minLabel: "Pas du tout", maxLabel: "Tout à fait", pick: "weakest", lowThreshold: 40, highThreshold: 70 };
  const spec: Array<[string, string, string]> = [
    ["Vie professionnelle", "Mon travail me donne de l'énergie", "J'avance vers mes objectifs professionnels"],
    ["Finances", "Je suis serein avec mon budget", "J'arrive à mettre de l'argent de côté"],
    ["Santé et énergie", "Je me sens en forme au quotidien", "Je prends soin de mon sommeil et de mon corps"],
    ["Relations", "Je me sens entouré et soutenu", "Je consacre du temps aux personnes qui comptent"],
    ["Développement personnel", "J'apprends et je progresse régulièrement", "J'ai confiance en mes capacités"],
    ["Loisirs", "Je prends du temps pour moi", "J'ai des activités qui me ressourcent"],
  ];
  config.domains = spec.map(([name]) => blankDomain(name));
  config.questions = spec.flatMap(([, a, b], i) => [blankScaleQuestion(a, config.domains![i]!.id), blankScaleQuestion(b, config.domains![i]!.id)]);
  config.profiles = config.domains.map((d, i) => {
    const p = blankProfile(`Priorité : ${d.name.toLowerCase()}`, config.domains!.length - i);
    p.domainId = d.id;
    p.resultTitle = `Votre priorité : ${d.name.toLowerCase()}`;
    p.description = `C'est le domaine de votre vie qui a le plus besoin d'attention en ce moment.`;
    p.resultContent = `Votre roue montre que le domaine « ${d.name} » est aujourd'hui le moins nourri. C'est une bonne nouvelle : c'est là que de petits changements auront le plus d'effet sur votre équilibre global. Regardez aussi vos points forts : ils sont vos meilleures ressources pour avancer.`;
    p.recommendations = [`Choisissez une action simple pour « ${d.name} » cette semaine`, "Appuyez-vous sur vos domaines forts", "Faites le point dans un mois"];
    return p;
  });
  config.result.fallbackTitle = "Votre roue";
  config.result.fallbackContent = "Voici votre roue : elle montre vos zones fortes, neutres et à renforcer.";
  config.introduction = "Notez chaque affirmation de 1 (pas du tout) à 10 (tout à fait). En 3 minutes, vous obtenez votre roue : vos zones fortes, neutres et celles à renforcer.";
  config.estimatedMinutes = 3;
  return config;
}
