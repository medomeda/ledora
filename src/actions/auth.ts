"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { authed, fieldErrorsOf, safeNext, toFailure, type ActionResult } from "@/actions/_shared";
import { formatWait, recordFailure, recordSuccess, waitMs } from "@/lib/security/throttle";
import { clientIp, deleteOtherSessions, deleteUserSession, logAuthEvent, markReauth, userAgentOf } from "@/server/auth-guard";
import "@/server/bootstrap";
import { isDemoMode } from "@/lib/demo";
import { isStaff } from "@/lib/permissions/staff";
import { getAuth } from "@/lib/auth/auth";
import { closeSession, currentSessionWithUser, getSession, openSession } from "@/lib/auth/session";
import { lastMailTo, mailIsSimulated } from "@/server/mailer";
import { changePasswordSchema, forgotPasswordSchema, loginSchema, profileSchema, registerSchema, resetPasswordSchema } from "@/lib/validations";
import { read, tx } from "@/server/db/store";
import { normalizeEmail } from "@/lib/utils/text";
import * as auth from "@/services/auth.service";
import { z } from "zod";

export async function registerAction(raw: unknown): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Certains champs sont invalides.", fieldErrors: fieldErrorsOf(parsed.error) };
  if (!(await read("settings", (s) => s.settings.registrationsOpen))) return { ok: false, error: "Les inscriptions sont momentanément fermées." };
  try {
    await tx({ email: normalizeEmail(parsed.data.email) }, (s) => auth.register(s, parsed.data));
    await openSession(parsed.data.email, parsed.data.password);
  } catch (err) {
    return toFailure(err);
  }
  redirect("/onboarding");
}

export async function loginAction(raw: unknown): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Certains champs sont invalides.", fieldErrors: fieldErrorsOf(parsed.error) };
  const h = await headers();
  const email = normalizeEmail(parsed.data.email);
  const meta = { email, ip: clientIp(h), userAgent: userAgentOf(h) };
  const keys = { scope: "login", email, ip: meta.ip };
  // Anti force brute (lib/security/throttle.ts) : délai progressif par e-mail + IP, plafonds par IP et par e-mail.
  const wait = waitMs(keys);
  if (wait > 0) {
    await logAuthEvent({ type: "login_blocked", ...meta, detail: `attente ${formatWait(wait)}` });
    return { ok: false, error: `Trop de tentatives. Réessayez dans ${formatWait(wait)}.` };
  }
  const user = await read({ email }, (s) => auth.authenticate(s, parsed.data.email, parsed.data.password));
  if (!user) {
    recordFailure(keys);
    await logAuthEvent({ type: "login_failure", ...meta });
    return { ok: false, error: "Email ou mot de passe incorrect." };
  }
  recordSuccess(keys);
  if (user.disabledAt) return { ok: false, error: "Votre accès est désactivé. Contactez un administrateur." };
  try {
    await openSession(parsed.data.email, parsed.data.password);
  } catch {
    return { ok: false, error: "Email ou mot de passe incorrect." };
  }
  await logAuthEvent({ type: "login_success", ...meta, userId: user.id, detail: isStaff(user.role) ? "équipe" : "" });
  redirect(safeNext(parsed.data.next, isStaff(user.role) ? "/admin" : "/dashboard"));
}

export async function logoutAction(): Promise<void> {
  const user = await getSession();
  if (user) { const h = await headers(); await logAuthEvent({ type: "logout", email: user.email, userId: user.id, ip: clientIp(h), userAgent: userAgentOf(h) }); }
  await closeSession();
  redirect("/login");
}

/**
 * Demande de réinitialisation : Better Auth crée le jeton et « envoie » l'email (server/mailer.ts). Réponse identique que le compte
 * existe ou non. SÉCURITÉ : tant qu'aucun fournisseur d'envoi n'est configuré, le lien ne doit JAMAIS être renvoyé à l'écran
 * (n'importe qui connaissant une adresse pourrait alors prendre le compte, administrateur compris). Il n'est affiché que dans
 * le mode test (instance de démonstration) et jamais pour un compte d'équipe. Hors mode test sans fournisseur d'e-mails, aucun
 * jeton n'est créé : la réinitialisation passe par un administrateur (Administration → Comptes).
 */
export async function forgotPasswordAction(raw: unknown): Promise<ActionResult<{ link: string | null; emailsOff: boolean }>> {
  const parsed = forgotPasswordSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Adresse email invalide.", fieldErrors: fieldErrorsOf(parsed.error) };
  const keys = { scope: "reset", email: normalizeEmail(parsed.data.email), ip: clientIp(await headers()) };
  const wait = waitMs(keys);
  if (wait > 0) return { ok: false, error: `Trop de demandes. Réessayez dans ${formatWait(wait)}.` };
  recordFailure(keys); // chaque demande compte : on ne peut pas inonder une adresse de liens
  const simulated = mailIsSimulated();
  if (simulated && !isDemoMode()) return { ok: true, data: { link: null, emailsOff: true } };
  try {
    await (await getAuth()).api.requestPasswordReset({ body: { email: parsed.data.email, redirectTo: "/reset-password" }, headers: await headers() });
  } catch {
    // Réponse volontairement identique : on ne révèle rien sur l'existence du compte.
  }
  let link: string | null = null;
  if (simulated) {
    const role = await read({ email: normalizeEmail(parsed.data.email) }, (s) => s.users.find((u) => u.email === normalizeEmail(parsed.data.email))?.role);
    if (role === "user") link = lastMailTo(parsed.data.email)?.link ?? null; // jamais pour un compte d'équipe
  }
  return { ok: true, data: { link, emailsOff: false } };
}

export async function resetPasswordAction(raw: unknown): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Certains champs sont invalides.", fieldErrors: fieldErrorsOf(parsed.error) };
  try {
    await (await getAuth()).api.resetPassword({ body: { newPassword: parsed.data.password, token: parsed.data.token } });
  } catch {
    return { ok: false, error: "Ce lien est invalide ou a expiré." };
  }
  redirect("/login?reset=1");
}

/** Simulation de la vérification d'adresse : confirme directement le compte connecté. */
export async function confirmEmailAction(): Promise<ActionResult> {
  return authed(z.object({}), {}, async (_i, ctx, _u, db) => {
    await db.txv((s) => {
      const u = s.users.find((x) => x.id === ctx.userId);
      if (u) u.emailVerified = true;
    });
  });
}

export async function updateProfileAction(raw: unknown): Promise<ActionResult> {
  const res = await authed(profileSchema, raw, (input, ctx, _u, db) => db.txv((s) => auth.updateProfile(s, ctx.userId, input, ctx.now)));
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function changePasswordAction(raw: unknown): Promise<ActionResult> {
  const user = await getSession();
  if (!user) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = changePasswordSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Certains champs sont invalides.", fieldErrors: fieldErrorsOf(parsed.error) };
  try {
    const api = (await getAuth()).api;
    await api.changePassword({ body: { currentPassword: parsed.data.currentPassword, newPassword: parsed.data.newPassword }, headers: await headers() });
    // Les AUTRES sessions sont fermées ; la session courante garde son jeton (sinon la page se rafraîchit avec un cookie déjà périmé et renvoie à la connexion).
    await api.revokeOtherSessions({ headers: await headers() });
    return { ok: true, data: undefined, message: "Mot de passe modifié. Vos autres sessions ont été fermées." };
  } catch {
    return { ok: false, error: "Mot de passe actuel incorrect.", fieldErrors: { currentPassword: "Mot de passe incorrect." } };
  }
}

// ---- Ressaisie du mot de passe, présence, appareils connectés ---------------------------------------------------------

/**
 * Ressaisie du mot de passe avant une action sensible de l'administration : la session redevient « fraîche » pendant 15 min.
 * Même anti force brute que la connexion.
 */
export async function reauthAction(raw: unknown): Promise<ActionResult> {
  const parsed = z.object({ password: z.string().min(1, "Saisissez votre mot de passe.").max(128) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Saisissez votre mot de passe.", fieldErrors: fieldErrorsOf(parsed.error) };
  const current = await currentSessionWithUser();
  if (!current) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  const { user, session } = current;
  const h = await headers();
  const meta = { email: user.email, userId: user.id, ip: clientIp(h), userAgent: userAgentOf(h) };
  const keys = { scope: "reauth", email: user.email, ip: meta.ip };
  const wait = waitMs(keys);
  if (wait > 0) return { ok: false, error: `Trop de tentatives. Réessayez dans ${formatWait(wait)}.` };
  const ok = await read({ email: user.email }, (s) => !!auth.authenticate(s, user.email, parsed.data.password));
  if (!ok) {
    recordFailure(keys);
    await logAuthEvent({ type: "reauth_failure", ...meta });
    return { ok: false, error: "Mot de passe incorrect.", fieldErrors: { password: "Mot de passe incorrect." } };
  }
  recordSuccess(keys);
  await markReauth(session.id);
  await logAuthEvent({ type: "reauth_success", ...meta });
  return { ok: true, data: undefined };
}

/**
 * Signal de présence : l'interface l'envoie quand l'utilisateur est actif sur la page (souris, clavier) sans faire de requête.
 * La vérification de la session (getSession) enregistre l'activité ; une session déjà expirée renvoie `ok: false`.
 */
export async function keepAliveAction(): Promise<{ ok: boolean }> {
  return { ok: !!(await getSession()) };
}

/** Déconnecte un de SES appareils (jamais la session en cours : pour elle, « Se déconnecter »). */
export async function revokeMySessionAction(raw: unknown): Promise<ActionResult> {
  const parsed = z.object({ sessionId: z.string().min(1).max(64) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Appareil introuvable." };
  const current = await currentSessionWithUser();
  if (!current) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  const { user, session } = current;
  if (parsed.data.sessionId === session.id) return { ok: false, error: "Pour cet appareil, utilisez « Se déconnecter »." };
  if (!(await deleteUserSession(user.id, parsed.data.sessionId))) return { ok: false, error: "Appareil introuvable." };
  const h = await headers();
  await logAuthEvent({ type: "session_revoked", email: user.email, userId: user.id, ip: clientIp(h), userAgent: userAgentOf(h), detail: "1 appareil" });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function revokeOtherMySessionsAction(): Promise<ActionResult<{ count: number }>> {
  const current = await currentSessionWithUser();
  if (!current) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  const { user, session } = current;
  const count = await deleteOtherSessions(user.id, session.id);
  const h = await headers();
  if (count) await logAuthEvent({ type: "session_revoked", email: user.email, userId: user.id, ip: clientIp(h), userAgent: userAgentOf(h), detail: `${count} appareil(s)` });
  revalidatePath("/", "layout");
  return { ok: true, data: { count } };
}
