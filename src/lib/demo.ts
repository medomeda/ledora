/**
 * Mode test / démonstration (comme KOTI). Actif : bandeau « Version de démonstration », comptes fictifs sur la page de
 * connexion, page /guide, jeu de données simulées chargé dans une base vide.
 *  - développement : actif sauf LEADORA_DEMO_MODE=0 ;
 *  - production : actif seulement si LEADORA_DEMO_MODE=1 (phase de test d'un déploiement ; à passer à 0 pour la production réelle).
 * LEADORA_ALLOW_DEMO_RESET=1 autorise en plus la remise à zéro de la démonstration (bouton d'administration et route protégée).
 */
export const isDemoMode = (): boolean => (process.env.NODE_ENV === "production" ? process.env.LEADORA_DEMO_MODE === "1" : process.env.LEADORA_DEMO_MODE !== "0");
export const canResetDemo = (): boolean => isDemoMode() && process.env.LEADORA_ALLOW_DEMO_RESET === "1";

/** Comptes fictifs du jeu de démonstration (mot de passe commun, public). */
export const DEMO_PASSWORD = "Leadora2026";
export const DEMO_ACCOUNTS = [
  { email: "demo@leadora.app", label: "Coach (espace complet)", detail: "4 quiz, environ 300 prospects, statistiques sur 35 jours", area: "Espace client" },
  { email: "nouveau@leadora.app", label: "Nouveau client (espace vide)", detail: "Onboarding, états vides, premier quiz à créer", area: "Espace client" },
  { email: "admin@leadora.app", label: "Administrateur", detail: "Tous les droits : comptes, offres, équipe, réglages", area: "Administration" },
  { email: "support@leadora.app", label: "Support", detail: "Aide les clients, modère les quiz ; pas d'offres ni de réglages", area: "Administration" },
  { email: "lecture@leadora.app", label: "Lecture seule", detail: "Consulte l'administration, ne modifie rien", area: "Administration" },
] as const;

/**
 * Administrateur PERSONNALISÉ du mode test : si LEADORA_BOOTSTRAP_ADMIN_EMAIL et _PASSWORD (12 caractères minimum) sont définis,
 * le jeu de démonstration crée CE compte d'administrateur (au lieu de admin@leadora.app, dont le mot de passe est public) ; il
 * est recréé à l'identique à chaque remise à zéro. Sans ces variables, le compte public admin@leadora.app est utilisé.
 */
export function customAdmin(): { email: string; password: string; name: string } | null {
  const email = process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.LEADORA_BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password || password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (DEMO_ACCOUNTS.some((a) => a.email === email)) return null; // ne pas écraser un compte fictif
  return { email, password, name: process.env.LEADORA_BOOTSTRAP_ADMIN_NAME?.trim() || "Administrateur Leadora" };
}

/** Comptes fictifs à montrer aux testeurs : sans le compte administrateur public quand un administrateur personnalisé existe. */
export const demoAccounts = () => (customAdmin() ? DEMO_ACCOUNTS.filter((a) => a.email !== "admin@leadora.app") : DEMO_ACCOUNTS);
