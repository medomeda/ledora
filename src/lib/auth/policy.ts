import { isStaff } from "@/lib/permissions/staff";
import type { User } from "@/types/domain";

/**
 * Politique de session, selon le rôle. Les valeurs sont volontairement regroupées ici pour être ajustées facilement.
 *  - équipe (administration) : déconnexion après 30 min sans activité, et au plus tard 24 h après la connexion ;
 *  - clients : déconnexion après 7 jours sans activité, et au plus tard 30 jours après la connexion.
 * L'« activité » est la dernière requête authentifiée (pages, actions) ou le signal de présence envoyé par l'interface.
 */
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const SESSION_POLICY = {
  staff: { idleMs: 30 * MIN, maxMs: 24 * HOUR },
  client: { idleMs: 7 * DAY, maxMs: 30 * DAY },
} as const;

/** Durée pendant laquelle une authentification reste « fraîche » pour les actions sensibles de l'administration. */
export const REAUTH_WINDOW_MS = 15 * MIN;
/** On n'enregistre l'activité qu'une fois par minute au plus (une écriture par minute, pas une par requête). */
export const ACTIVITY_WRITE_EVERY_MS = MIN;

export const policyFor = (role: User["role"] | undefined) => (isStaff(role ?? "user") ? SESSION_POLICY.staff : SESSION_POLICY.client);

export type SessionVerdict = "ok" | "idle" | "max";

/** La session est-elle encore valable ? `idle` : inactive trop longtemps ; `max` : durée maximale dépassée. */
export function sessionVerdict(input: { role: User["role"] | undefined; createdAt: Date; lastActivity: Date; now: Date }): SessionVerdict {
  const p = policyFor(input.role);
  if (input.now.getTime() - input.createdAt.getTime() > p.maxMs) return "max";
  if (input.now.getTime() - input.lastActivity.getTime() > p.idleMs) return "idle";
  return "ok";
}

/** Authentification récente (connexion ou mot de passe ressaisi) : condition des actions sensibles de l'administration. */
export function isFresh(input: { createdAt: Date; reauthAt: Date | null; now: Date }): boolean {
  const last = Math.max(input.createdAt.getTime(), input.reauthAt?.getTime() ?? 0);
  return input.now.getTime() - last <= REAUTH_WINDOW_MS;
}
