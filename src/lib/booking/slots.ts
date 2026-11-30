import type { BookingSettings, WeekdayKey, WeeklyHours } from "@/types/domain";
import { addDays, DEFAULT_TIMEZONE, fromMinutes, localDate, toMinutes, weekdayOf, zonedToUtc } from "@/lib/booking/time";

export const WEEKDAYS: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const WEEKDAY_LABELS: Record<WeekdayKey, string> = { mon: "Lundi", tue: "Mardi", wed: "Mercredi", thu: "Jeudi", fri: "Vendredi", sat: "Samedi", sun: "Dimanche" };
export const DURATIONS = [15, 30, 45, 60, 90] as const;
export const MAX_RANGES_PER_DAY = 4;

export function defaultWeekly(): WeeklyHours {
  const workday = [{ start: "09:00", end: "12:00" }, { start: "14:00", end: "17:00" }];
  return { mon: workday, tue: workday, wed: workday, thu: workday, fri: workday, sat: [], sun: [] };
}

export function defaultSettings(businessId: string, now: Date): BookingSettings {
  return { businessId, timezone: DEFAULT_TIMEZONE, weekly: defaultWeekly(), blockedDates: [], minNoticeHours: 12, horizonDays: 30, updatedAt: now.toISOString() };
}

/** Pas entre deux débuts de créneau : la durée du rendez-vous, au plus 30 minutes. */
export const slotStep = (durationMin: number) => Math.min(durationMin, 30);

export interface Busy { start: Date; end: Date }

/**
 * Débuts de créneaux réservables (ISO, UTC), triés. Un créneau est proposé s'il tient dans une plage d'ouverture (heure locale de
 * l'entrepreneur), un jour non bloqué, respecte le délai de prévenance et l'horizon, et ne chevauche aucun rendez-vous existant.
 */
export function computeSlots(settings: Pick<BookingSettings, "timezone" | "weekly" | "blockedDates" | "minNoticeHours" | "horizonDays">, durationMin: number, busy: Busy[], now: Date): string[] {
  const tz = settings.timezone;
  const earliest = now.getTime() + settings.minNoticeHours * 3_600_000;
  const latest = now.getTime() + settings.horizonDays * 86_400_000;
  const today = localDate(now, tz);
  const blocked = new Set(settings.blockedDates);
  const step = slotStep(durationMin);
  const out: string[] = [];
  for (let d = 0; d <= settings.horizonDays + 1; d++) {
    const date = addDays(today, d);
    if (blocked.has(date)) continue;
    for (const range of settings.weekly[weekdayOf(date)]) {
      for (let t = toMinutes(range.start); t + durationMin <= toMinutes(range.end); t += step) {
        const start = zonedToUtc(date, fromMinutes(t), tz);
        const ms = start.getTime();
        if (ms < earliest || ms > latest) continue;
        const end = ms + durationMin * 60_000;
        if (busy.some((b) => ms < b.end.getTime() && end > b.start.getTime())) continue;
        out.push(start.toISOString());
      }
    }
  }
  return [...new Set(out)].sort();
}

/** Contrôle des horaires saisis : retourne un message d'erreur, ou `null` s'ils sont valides. */
export function validateWeekly(weekly: WeeklyHours): string | null {
  for (const day of WEEKDAYS) {
    const ranges = weekly[day];
    if (!Array.isArray(ranges)) return "Horaires invalides.";
    if (ranges.length > MAX_RANGES_PER_DAY) return `${WEEKDAY_LABELS[day]} : ${MAX_RANGES_PER_DAY} plages au maximum.`;
    const sorted = [...ranges].sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 0; i < sorted.length; i++) {
      const r = sorted[i]!;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.end)) return `${WEEKDAY_LABELS[day]} : heure invalide.`;
      if (toMinutes(r.start) >= toMinutes(r.end)) return `${WEEKDAY_LABELS[day]} : la fin doit être après le début.`;
      if (i > 0 && toMinutes(sorted[i - 1]!.end) > toMinutes(r.start)) return `${WEEKDAY_LABELS[day]} : les plages ne doivent pas se chevaucher.`;
    }
  }
  return null;
}
