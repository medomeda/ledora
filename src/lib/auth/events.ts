/** Types d'événements du journal des connexions, et leurs libellés. */
export const AUTH_EVENT_LABELS = {
  login_success: "Connexion réussie",
  login_failure: "Mot de passe refusé",
  login_blocked: "Tentative bloquée (trop d'essais)",
  logout: "Déconnexion",
  session_expired_idle: "Session expirée (inactivité)",
  session_expired_max: "Session expirée (durée maximale)",
  reauth_success: "Mot de passe ressaisi",
  reauth_failure: "Ressaisie du mot de passe refusée",
  session_revoked: "Appareil déconnecté à distance",
} as const;
export type AuthEventType = keyof typeof AUTH_EVENT_LABELS;
export const AUTH_EVENT_TYPES = Object.keys(AUTH_EVENT_LABELS) as AuthEventType[];

/** « Chrome sur macOS » à partir d'un User-Agent (affichage seulement ; jamais utilisé pour une décision de sécurité). */
export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return "Appareil inconnu";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navigateur";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "système inconnu";
  return `${browser} sur ${os}`;
}
