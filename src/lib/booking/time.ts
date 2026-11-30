/**
 * Fuseaux horaires et créneaux. Les horaires d'ouverture sont exprimés en heure LOCALE de l'entrepreneur (« 09:00 » à Abidjan) ;
 * les rendez-vous sont stockés en UTC. Tout passe par `Intl` (aucune dépendance) : les changements d'heure sont gérés par le système.
 */

export const DEFAULT_TIMEZONE = "Africa/Abidjan";

/**
 * Fuseaux proposés dans les listes. Liste fixe (et non `Intl.supportedValuesOf`) : celle du navigateur diffère de celle du serveur,
 * ce qui casserait l'hydratation. Un fuseau détecté ou déjà enregistré est toujours ajouté à la liste par l'appelant.
 */
export const TIMEZONES = [
  "Africa/Abidjan", "Africa/Accra", "Africa/Addis_Ababa", "Africa/Algiers", "Africa/Bamako", "Africa/Brazzaville", "Africa/Cairo", "Africa/Casablanca", "Africa/Conakry", "Africa/Dakar",
  "Africa/Dar_es_Salaam", "Africa/Douala", "Africa/Johannesburg", "Africa/Kinshasa", "Africa/Lagos", "Africa/Libreville", "Africa/Lome", "Africa/Luanda", "Africa/Nairobi", "Africa/Niamey",
  "Africa/Nouakchott", "Africa/Ouagadougou", "Africa/Tunis",
  "Europe/Amsterdam", "Europe/Berlin", "Europe/Brussels", "Europe/Lisbon", "Europe/London", "Europe/Madrid", "Europe/Paris", "Europe/Rome", "Europe/Zurich",
  "America/Chicago", "America/Guadeloupe", "America/Los_Angeles", "America/Martinique", "America/New_York", "America/Port-au-Prince", "America/Sao_Paulo", "America/Toronto",
  "Asia/Beirut", "Asia/Dubai", "Asia/Istanbul", "Asia/Kolkata", "Asia/Shanghai", "Asia/Singapore", "Asia/Tokyo",
  "Indian/Antananarivo", "Indian/Mauritius", "Indian/Reunion", "Pacific/Noumea", "Pacific/Tahiti", "UTC",
];

export function isValidTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat("fr-FR", { timeZone: tz }); return true; } catch { return false; }
}

/** Décalage (en ms) entre l'heure locale d'un fuseau et l'UTC, à un instant donné. */
function offsetMs(tz: string, at: Date): number {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - at.getTime();
}

/** « 2026-12-14 » + « 09:30 » dans `tz` → instant UTC correspondant. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetMs(tz, new Date(guess));
  // Second passage : corrige le cas d'un changement d'heure entre l'estimation et le résultat.
  return new Date(guess - offsetMs(tz, new Date(first)));
}

/** Jour local (AAAA-MM-JJ) d'un instant dans un fuseau. */
export function localDate(at: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Jour de la semaine (« mon »…« sun ») d'une date AAAA-MM-JJ (calendrier grégorien, indépendant du fuseau). */
export function weekdayOf(date: string): "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun" {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return (["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const)[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const toMinutes = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number) as [number, number]; return h * 60 + m; };
export const fromMinutes = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

const fmt = (tz: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: tz, ...opts });
/** « lundi 14 décembre 2026 à 09:30 » dans le fuseau demandé. */
export const formatLong = (iso: string | Date, tz: string) => fmt(tz, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const formatTime = (iso: string | Date, tz: string) => fmt(tz, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
export const formatShort = (iso: string | Date, tz: string) => fmt(tz, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Libellé « Abidjan (UTC+0) » d'un fuseau, pour l'affichage. */
export function timezoneLabel(tz: string, at: Date = new Date()): string {
  const name = tz.split("/").pop()!.replace(/_/g, " ");
  const mins = Math.round(offsetMs(tz, at) / 60000);
  const sign = mins < 0 ? "−" : "+";
  const h = Math.floor(Math.abs(mins) / 60), m = Math.abs(mins) % 60;
  return `${name} (UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""})`;
}
