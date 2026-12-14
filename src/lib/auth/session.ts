import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import "@/server/bootstrap";
import { can, isStaff, type Permission } from "@/lib/permissions/staff";
import { getAuth } from "@/lib/auth/auth";
import { ACTIVITY_WRITE_EVERY_MS, sessionVerdict } from "@/lib/auth/policy";
import { clientIp, deleteSession, logAuthEvent, touchSession, userAgentOf } from "@/server/auth-guard";
import { read } from "@/server/db/store";
import type { Business, User } from "@/types/domain";

/**
 * Sessions : gérées par Better Auth (cookie signé « leadora.session_token », session stockée dans la table `sessions`,
 * durée et inactivité selon le rôle : lib/auth/policy.ts). Ce module n'expose que ce dont l'application a besoin.
 */
export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  emailVerified: boolean;
  role: User["role"];
  createdAt: string;
}

interface LoadedSession {
  user: SessionUser | null;
  /** Session courante : identifiant et date de connexion (ressaisie du mot de passe). */
  session: { id: string; createdAt: Date } | null;
  /** La session vient d'expirer (inactivité ou durée maximale) : on le dit à l'utilisateur sur la page de connexion. */
  expired: boolean;
}

/**
 * Lecture ET contrôle de la session courante. Mémoïsée par rendu de page ; dans une Server Action, `cache` ne mémoïse pas :
 * chaque appel relit alors la session (c'est pourquoi tout ce qui en dépend passe par cette fonction, et non par un état partagé).
 */
const loadSession = cache(async (): Promise<LoadedSession> => {
  // headers() d'abord : cela rend la page dynamique AVANT tout accès à la base (rien ne doit lire la base à la compilation).
  const h = await headers();
  const auth = await getAuth();
  const res = await auth.api.getSession({ headers: h });
  if (!res) return { user: null, session: null, expired: false };
  const u = res.user as typeof res.user & { firstName?: string; lastName?: string; role?: User["role"]; disabledAt?: Date | string | null };
  if (u.disabledAt) return { user: null, session: null, expired: false };
  // Politique de session (lib/auth/policy.ts) : inactivité et durée maximale, plus courtes pour l'équipe que pour les clients.
  const now = new Date();
  const session = res.session as { id: string; createdAt: Date | string; updatedAt: Date | string };
  const createdAt = new Date(session.createdAt);
  const lastActivity = new Date(session.updatedAt);
  const verdict = sessionVerdict({ role: u.role, createdAt, lastActivity, now });
  if (verdict !== "ok") {
    await deleteSession(session.id);
    await logAuthEvent({ type: verdict === "idle" ? "session_expired_idle" : "session_expired_max", email: u.email, userId: u.id, ip: clientIp(h), userAgent: userAgentOf(h) });
    return { user: null, session: null, expired: true };
  }
  if (now.getTime() - lastActivity.getTime() > ACTIVITY_WRITE_EVERY_MS) await touchSession(session.id, now);
  return {
    user: { id: u.id, email: u.email, firstName: u.firstName ?? "", lastName: u.lastName ?? "", emailVerified: !!u.emailVerified, role: (u.role ?? "user") as User["role"], createdAt: new Date(u.createdAt).toISOString() },
    session: { id: session.id, createdAt },
    expired: false,
  };
});

/** Session courante (mémoïsée par requête). Un collaborateur désactivé ou une session expirée n'ont plus de session valide. */
export const getSession = async (): Promise<SessionUser | null> => (await loadSession()).user;

/** Utilisateur ET session courante, lus ensemble (même contrôle, même instant). */
export async function currentSessionWithUser(): Promise<{ user: SessionUser; session: { id: string; createdAt: Date } } | null> {
  const l = await loadSession();
  return l.user && l.session ? { user: l.user, session: l.session } : null;
}

/** Identifiant et date de connexion de la session courante. */
export async function currentSession(): Promise<{ id: string; createdAt: Date } | null> {
  return (await loadSession()).session;
}

const loginUrl = (expired: boolean, next?: string) => {
  const p = new URLSearchParams();
  if (next) p.set("next", next);
  if (expired) p.set("expired", "1");
  const q = p.toString();
  return q ? `/login?${q}` : "/login";
};

/** Ouvre une session (cookie posé par Better Auth). Lève une erreur si les identifiants sont refusés. */
export async function openSession(email: string, password: string): Promise<void> {
  const auth = await getAuth();
  await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
}

export async function closeSession(): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
}

/** Pages privées : redirige vers la connexion si nécessaire. */
export async function requireUser(next?: string): Promise<SessionUser> {
  const { user, expired } = await loadSession();
  if (!user) redirect(loginUrl(expired, next));
  // Un administrateur sans espace client n'a pas de pages « client » : son poste de travail est /admin.
  if (isStaff(user.role) && !(await getBusinessOf(user.id))) redirect("/admin");
  return user;
}

export const getBusinessOf = cache(async (userId: string): Promise<Business | null> => read({ account: userId }, (s) => s.businesses.find((b) => b.ownerId === userId) ?? null));

/** Pages du back-office : réservées à l'équipe, selon la permission requise. Tout autre visiteur voit une page 404 (l'existence de /admin n'est pas révélée). */
export async function requireStaffUser(next = "/admin", permission: Permission = "view"): Promise<SessionUser> {
  const { user, expired } = await loadSession();
  if (!user) redirect(loginUrl(expired, next));
  if (!can(user.role, permission)) notFound();
  return user;
}
