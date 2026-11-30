import type { LeadStatus } from "@/types/domain";

/**
 * Température d'un prospect : un indicateur simple (chaud / tiède / froid) pour savoir qui contacter en premier.
 * Il mesure l'ENGAGEMENT (coordonnées laissées, rendez-vous, retours, fraîcheur), pas le score du quiz : un score élevé
 * ne veut pas dire « prêt à acheter » (selon le quiz, il peut signifier l'inverse).
 */
export type Temperature = "hot" | "warm" | "cold";

export interface TemperatureInput {
  status: LeadStatus;
  hasPhone: boolean;
  marketingConsent: boolean;
  /** Nombre de participations terminées. */
  completedParticipations: number;
  /** Rendez-vous à venir ou déjà tenus. */
  appointments: number;
  createdAt: string;
}

export interface TemperatureResult {
  /** `null` pour un prospect clos (converti ou non intéressé) : la température n'a plus de sens. */
  level: Temperature | null;
  points: number;
  /** Raisons lisibles, affichées dans l'infobulle. */
  reasons: string[];
}

export const TEMPERATURE_LABELS: Record<Temperature, string> = { hot: "Chaud", warm: "Tiède", cold: "Froid" };

const DAY = 86_400_000;

export function leadTemperature(i: TemperatureInput, now: Date): TemperatureResult {
  if (i.status === "converted" || i.status === "not_interested") return { level: null, points: 0, reasons: [] };
  let points = 0;
  const reasons: string[] = [];
  const add = (n: number, why: string) => { points += n; reasons.push(why); };

  if (i.appointments > 0) add(4, i.appointments > 1 ? "A pris plusieurs rendez-vous" : "A pris rendez-vous");
  if (i.status === "qualified") add(2, "Qualifié");
  if (i.hasPhone) add(2, "A laissé son téléphone");
  if (i.completedParticipations > 1) add(2, "A fait plusieurs quiz");
  if (i.marketingConsent) add(1, "Accepte de recevoir vos messages");
  const age = (now.getTime() - new Date(i.createdAt).getTime()) / DAY;
  if (age <= 7) add(2, "Inscrit cette semaine");
  else if (age <= 30) add(1, "Inscrit ce mois-ci");
  else reasons.push("Inscrit depuis plus d'un mois");

  const level: Temperature = points >= 5 ? "hot" : points >= 3 ? "warm" : "cold";
  return { level, points, reasons };
}
