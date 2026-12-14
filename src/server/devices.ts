import "server-only";
import { deviceLabel } from "@/lib/auth/events";
import { currentSession } from "@/lib/auth/session";
import { listUserSessions } from "@/server/auth-guard";
import type { DeviceRow } from "@/components/forms/sessions-list";

/** Appareils connectés de l'utilisateur, la session en cours en premier. */
export async function myDevices(userId: string): Promise<DeviceRow[]> {
  const current = await currentSession();
  const rows = (await listUserSessions(userId)).map((s) => ({ id: s.id, device: deviceLabel(s.userAgent), mobile: /iPhone|iPad|Android|Mobile/.test(s.userAgent ?? ""), ip: s.ipAddress, createdAt: s.createdAt.toISOString(), lastActivity: s.updatedAt.toISOString(), current: s.id === current?.id }));
  return rows.sort((a, b) => Number(b.current) - Number(a.current));
}
