/**
 * Anti force brute (connexion, mot de passe oublié, ressaisie du mot de passe). En mémoire : un seul serveur ; à déplacer vers un
 * stockage partagé (Redis) avant de lancer plusieurs instances.
 *
 * Trois compteurs complémentaires :
 *  - adresse e-mail + adresse IP : après 5 échecs, un délai qui DOUBLE à chaque nouvel échec (30 s, 1 min, 2 min… 15 min au plus).
 *    L'attaquant est freiné, mais il ne bloque pas le vrai titulaire, qui se connecte depuis une autre adresse IP ;
 *  - adresse IP seule : 30 échecs en 15 min, puis 15 min de blocage (une machine qui essaie beaucoup de comptes) ;
 *  - adresse e-mail seule : 50 échecs en 1 h (attaque répartie sur de nombreuses adresses IP contre un même compte).
 */
interface Entry { failures: number; windowStart: number; blockedUntil: number }
const store = new Map<string, Entry>();

const PAIR_FREE = 5;
const PAIR_BASE_MS = 30_000;
const PAIR_MAX_MS = 15 * 60_000;
const IP_MAX = 30;
const IP_WINDOW = 15 * 60_000;
const EMAIL_MAX = 50;
const EMAIL_WINDOW = 60 * 60_000;

function entry(key: string, windowMs: number, now: number): Entry {
  let e = store.get(key);
  if (!e || (now - e.windowStart > windowMs && e.blockedUntil <= now)) { e = { failures: 0, windowStart: now, blockedUntil: 0 }; store.set(key, e); }
  return e;
}

export interface ThrottleKeys { scope: string; email: string; ip: string }
const keys = (k: ThrottleKeys) => ({ pair: `${k.scope}:pair:${k.email}:${k.ip}`, ip: `${k.scope}:ip:${k.ip}`, email: `${k.scope}:email:${k.email}` });

/** Temps d'attente restant (ms) avant un nouvel essai ; 0 = autorisé. */
export function waitMs(k: ThrottleKeys, now = Date.now()): number {
  const kk = keys(k);
  return Math.max(0, ...[kk.pair, kk.ip, kk.email].map((key) => (store.get(key)?.blockedUntil ?? 0) - now));
}

export function recordFailure(k: ThrottleKeys, now = Date.now()): void {
  const kk = keys(k);
  const pair = entry(kk.pair, 24 * 60 * 60_000, now);
  pair.failures++;
  if (pair.failures >= PAIR_FREE) pair.blockedUntil = now + Math.min(PAIR_MAX_MS, PAIR_BASE_MS * 2 ** (pair.failures - PAIR_FREE));
  const ip = entry(kk.ip, IP_WINDOW, now);
  if (++ip.failures >= IP_MAX) ip.blockedUntil = now + IP_WINDOW;
  const email = entry(kk.email, EMAIL_WINDOW, now);
  if (++email.failures >= EMAIL_MAX) email.blockedUntil = now + EMAIL_WINDOW;
}

/** Réussite : seul le compteur « e-mail + IP » est remis à zéro (les compteurs globaux protègent contre les autres attaquants). */
export function recordSuccess(k: ThrottleKeys): void {
  store.delete(keys(k).pair);
}

export const formatWait = (ms: number) => (ms >= 60_000 ? `${Math.ceil(ms / 60_000)} min` : `${Math.ceil(ms / 1000)} s`);

/** Tests uniquement. */
export const resetThrottle = () => store.clear();
