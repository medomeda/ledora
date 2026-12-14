import "server-only";
import type { z } from "zod";
import { isFresh } from "@/lib/auth/policy";
import { currentSession, getSession, type SessionUser } from "@/lib/auth/session";
import { getSessionInfo } from "@/server/auth-guard";
import { read, tx, txv, type DbState, type Scope } from "@/server/db/store";
import { ctxFor, type Ctx } from "@/server/context";
import { AppError } from "@/server/errors";

export type ActionResult<T = void> = { ok: true; data: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string>; /** Action sensible : le mot de passe doit être ressaisi (puis l'action relancée). */ reauth?: boolean };

/** Message et marqueur renvoyés quand une action sensible exige une authentification récente. */
export const REAUTH_REQUIRED = { ok: false as const, error: "Pour cette action sensible, confirmez votre mot de passe.", reauth: true };

/** Authentification récente (connexion ou mot de passe ressaisi il y a moins de 15 min) ? */
export async function hasFreshAuth(): Promise<boolean> {
  const session = await currentSession();
  if (!session) return false;
  const info = await getSessionInfo(session.id);
  return isFresh({ createdAt: session.createdAt, reauthAt: info?.reauthAt ?? null, now: new Date() });
}

export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.join(".") || "_"] ??= issue.message;
  return out;
}

/** Erreur métier → message utilisateur ; toute autre erreur → message générique avec code de référence (détail dans les journaux). */
export function toFailure(err: unknown): ActionResult<never> {
  if (err instanceof AppError) {
    if (err.code === "UNAUTHENTICATED") return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
    return { ok: false, error: err.message, fieldErrors: err.fieldErrors };
  }
  const ref = `E-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  console.error(`[${ref}] erreur inattendue`, err);
  return { ok: false, error: `Une erreur inattendue est survenue. Réessayez ; si cela se reproduit, communiquez le code ${ref} au support.` };
}

/**
 * Enveloppe commune des Server Actions privées : 1. session obligatoire ; 2. validation Zod de l'entrée
 * (aucune confiance dans le client) ; 3. le service applique les permissions dans une transaction ; 4. résultat typé.
 */
/** Accès aux données déjà borné à la portée de l'action (l'espace du client connecté, ou toute la plateforme pour l'administration). */
export interface Db {
  read<R>(fn: (s: Readonly<DbState>) => R): Promise<R>;
  tx<R>(fn: (s: DbState) => R): Promise<R>;
  txv(fn: (s: DbState) => unknown): Promise<void>;
}

export async function authed<S extends z.ZodType, T>(schema: S, raw: unknown, run: (input: z.output<S>, ctx: Ctx, user: SessionUser, db: Db) => T | Promise<T>, scope?: Scope): Promise<ActionResult<Awaited<T>>> {
  const user = await getSession();
  if (!user) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Certains champs sont invalides.", fieldErrors: fieldErrorsOf(parsed.error) };
  // Espace suspendu par un administrateur : plus aucune écriture.
  if (await read({ account: user.id }, (s) => s.businesses.some((b) => b.ownerId === user.id && b.status === "suspended"))) return { ok: false, error: "Votre espace est suspendu. Contactez le support." };
  const sc: Scope = scope ?? { user: user.id };
  const db: Db = { read: (fn) => read(sc, fn), tx: (fn) => tx(sc, fn), txv: (fn) => txv(sc, fn) };
  try {
    return { ok: true, data: await run(parsed.data, ctxFor(user.id), user, db) };
  } catch (err) {
    return toFailure(err);
  }
}

/** Limiteur en mémoire (anti force brute / abus). Remplacé par un stockage partagé en production multi-instances. */
const attempts = new Map<string, { count: number; resetAt: number }>();

function hit(key: string, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    attempts.set(key, fresh);
    return fresh;
  }
  entry.count++;
  return entry;
}

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  return hit(key, windowMs).count <= max;
}


/** N'autorise que des redirections internes. */
export function safeNext(next: unknown, fallback = "/dashboard"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.length > 512) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  try {
    const url = new URL(next, "http://leadora.local");
    return url.origin === "http://leadora.local" ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
