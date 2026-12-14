import "server-only";
import { and, desc, eq, ilike, ne, or, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AuthEventType } from "@/lib/auth/events";
import { getDb } from "@/server/db/store";
import * as schema from "@/server/db/schema";
import { newId } from "@/server/ids";

/**
 * Accès directs (hors modèle en mémoire) aux sessions et au journal des connexions : de petites écritures fréquentes qui ne doivent
 * pas prendre le verrou d'écriture global de l'application.
 */
type Orm = PgDatabase<PgQueryResultHKT, Record<string, never>>;
const orm = async () => (await getDb()) as Orm;

/** Adresse IP du client : lue dans X-Forwarded-For seulement derrière un proxy de confiance (TRUST_PROXY=1, cas de Coolify). */
export function clientIp(h: Headers): string {
  if (process.env.TRUST_PROXY === "1") return h.get("x-forwarded-for")?.split(",")[0]?.trim() || "inconnue";
  return "locale";
}
export const userAgentOf = (h: Headers) => (h.get("user-agent") ?? "").slice(0, 300) || null;

/** Écrit un événement du journal des connexions. Ne fait jamais échouer l'opération qui le déclenche. */
export async function logAuthEvent(e: { type: AuthEventType; email: string; userId?: string | null; ip?: string | null; userAgent?: string | null; detail?: string }): Promise<void> {
  try {
    await (await orm()).insert(schema.authEvents).values({ id: newId(), userId: e.userId ?? null, email: e.email.toLowerCase().slice(0, 254), type: e.type, ip: e.ip ?? null, userAgent: e.userAgent ?? null, detail: (e.detail ?? "").slice(0, 300), createdAt: new Date() });
  } catch (err) {
    console.error("[journal des connexions] écriture impossible", err);
  }
}

export interface AuthEventRow { id: string; userId: string | null; email: string; type: string; ip: string | null; userAgent: string | null; detail: string; createdAt: string }

export async function listAuthEvents(f: { q?: string; type?: string; page?: number; pageSize?: number }): Promise<{ rows: AuthEventRow[]; page: number; hasNext: boolean }> {
  const pageSize = f.pageSize ?? 50;
  const page = Math.max(1, f.page ?? 1);
  const conds: SQL[] = [];
  if (f.type) conds.push(eq(schema.authEvents.type, f.type));
  if (f.q?.trim()) conds.push(or(ilike(schema.authEvents.email, `%${f.q.trim()}%`), ilike(schema.authEvents.ip, `%${f.q.trim()}%`))!);
  const rows = await (await orm()).select().from(schema.authEvents).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.authEvents.createdAt)).limit(pageSize + 1).offset((page - 1) * pageSize);
  return { rows: rows.slice(0, pageSize).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })), page, hasNext: rows.length > pageSize };
}

// ---- Sessions ------------------------------------------------------------------------------------------------------

export interface SessionInfo { id: string; userId: string; createdAt: Date; updatedAt: Date; reauthAt: Date | null; ipAddress: string | null; userAgent: string | null }

export async function getSessionInfo(id: string): Promise<SessionInfo | null> {
  const [r] = await (await orm()).select({ id: schema.sessions.id, userId: schema.sessions.userId, createdAt: schema.sessions.createdAt, updatedAt: schema.sessions.updatedAt, reauthAt: schema.sessions.reauthAt, ipAddress: schema.sessions.ipAddress, userAgent: schema.sessions.userAgent }).from(schema.sessions).where(eq(schema.sessions.id, id));
  return r ?? null;
}

/** Enregistre l'activité (dernière requête) d'une session. */
export async function touchSession(id: string, at = new Date()): Promise<void> {
  await (await orm()).update(schema.sessions).set({ updatedAt: at }).where(eq(schema.sessions.id, id));
}

export async function markReauth(id: string, at = new Date()): Promise<void> {
  await (await orm()).update(schema.sessions).set({ reauthAt: at, updatedAt: at }).where(eq(schema.sessions.id, id));
}

export async function deleteSession(id: string): Promise<void> {
  await (await orm()).delete(schema.sessions).where(eq(schema.sessions.id, id));
}

export async function listUserSessions(userId: string): Promise<SessionInfo[]> {
  return (await orm()).select({ id: schema.sessions.id, userId: schema.sessions.userId, createdAt: schema.sessions.createdAt, updatedAt: schema.sessions.updatedAt, reauthAt: schema.sessions.reauthAt, ipAddress: schema.sessions.ipAddress, userAgent: schema.sessions.userAgent }).from(schema.sessions).where(eq(schema.sessions.userId, userId)).orderBy(desc(schema.sessions.updatedAt));
}

/** Supprime UNE session de cet utilisateur (jamais celle d'un autre). Renvoie vrai si elle existait. */
export async function deleteUserSession(userId: string, sessionId: string): Promise<boolean> {
  const rows = await (await orm()).delete(schema.sessions).where(and(eq(schema.sessions.id, sessionId), eq(schema.sessions.userId, userId))).returning({ id: schema.sessions.id });
  return rows.length > 0;
}

export async function deleteOtherSessions(userId: string, keepId: string): Promise<number> {
  const rows = await (await orm()).delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), ne(schema.sessions.id, keepId))).returning({ id: schema.sessions.id });
  return rows.length;
}
