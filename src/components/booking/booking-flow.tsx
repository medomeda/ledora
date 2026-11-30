"use client";
import { ArrowLeft, CalendarCheck, ChevronLeft, ChevronRight, Clock, Globe, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { LOCATION_LABELS_PUBLIC } from "@/lib/booking/labels";
import { TIMEZONES } from "@/lib/booking/time";
import { cn } from "@/lib/utils/cn";

interface Props {
  businessSlug: string;
  typeSlug: string;
  type: { name: string; description: string; durationMin: number; location: keyof typeof LOCATION_LABELS_PUBLIC };
  /** Débuts de créneaux libres (ISO, UTC). */
  slots: string[];
  businessTimezone: string;
}

const noop = () => () => {};
const dayKey = (iso: string | Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const timeLabel = (iso: string, tz: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const longDay = (key: string) => { const [y, m, d] = key.split("-").map(Number) as [number, number, number]; return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(Date.UTC(y, m - 1, d))); };
const monthLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, 1))); };
const WEEK = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

/** Choix du jour et du créneau, puis des coordonnées. Les heures sont affichées dans le fuseau du visiteur (modifiable). */
export function BookingFlow({ businessSlug, typeSlug, type, slots, businessTimezone }: Props) {
  const router = useRouter();
  // Fuseau détecté dans le navigateur ; le serveur affiche celui de l'entrepreneur (aucun écart d'hydratation).
  const detected = useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone || businessTimezone, () => businessTimezone);
  const [tzChoice, setTzChoice] = useState<string | null>(null);
  const tz = tzChoice ?? detected;

  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slots) { const k = dayKey(s, tz); (m.get(k) ?? m.set(k, []).get(k)!).push(s); }
    return m;
  }, [slots, tz]);
  const days = useMemo(() => [...byDay.keys()].sort(), [byDay]);

  const [month, setMonth] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", note: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const shownMonth = month ?? days[0]?.slice(0, 7) ?? "";
  const firstMonth = days[0]?.slice(0, 7), lastMonth = days[days.length - 1]?.slice(0, 7);
  const shiftMonth = (n: number) => { const [y, m] = shownMonth.split("-").map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };

  const grid = useMemo(() => {
    if (!shownMonth) return [];
    const [y, m] = shownMonth.split("-").map(Number) as [number, number];
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // lundi = 0
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${shownMonth}-${String(i + 1).padStart(2, "0")}`)];
  }, [shownMonth]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    setBusy(true); setProblem(null); setErrors({});
    try {
      const res = await fetch(`/api/public/rdv/${encodeURIComponent(businessSlug)}/${encodeURIComponent(typeSlug)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startsAt: slot, name: form.name, email: form.email, phone: form.phone, note: form.note, timezone: tz }) });
      const data = (await res.json()) as { token?: string; error?: string; fieldErrors?: Record<string, string> };
      if (res.ok && data.token) { router.push(`/rendez-vous/${data.token}`); return; }
      if (res.status === 409) { setProblem(data.error ?? "Ce créneau n'est plus disponible."); setSlot(null); router.refresh(); }
      else { setErrors(data.fieldErrors ?? {}); setProblem(data.fieldErrors ? null : (data.error ?? "Une erreur est survenue.")); }
    } catch { setProblem("Connexion impossible. Vérifiez votre réseau et réessayez."); }
    setBusy(false);
  }

  if (!slots.length) return <div className="rounded-xl border bg-card p-6 text-center"><p className="font-medium">Aucun créneau disponible pour le moment.</p><p className="mt-1 text-sm text-muted-foreground">Revenez bientôt, de nouvelles disponibilités sont ajoutées régulièrement.</p></div>;

  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm sm:px-6">
        <span className="flex items-center gap-2 text-muted-foreground"><Globe className="size-4" aria-hidden />Heures affichées dans le fuseau</span>
        <Select aria-label="Fuseau horaire" value={tz} onChange={(e) => { setTzChoice(e.target.value); setDay(null); setSlot(null); }} className="h-9 w-full max-w-64 sm:w-auto">
          {[...new Set([tz, businessTimezone, ...TIMEZONES])].map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
        </Select>
      </div>

      {slot ? (
        <form onSubmit={submit} className="space-y-4 p-4 sm:p-6" noValidate>
          <button type="button" onClick={() => setSlot(null)} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Changer de créneau</button>
          <div className="rounded-xl bg-muted p-4">
            <p className="font-display text-lg font-semibold first-letter:uppercase">{longDay(dayKey(slot, tz))}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"><span className="flex items-center gap-1.5"><Clock className="size-4" />{timeLabel(slot, tz)} · {type.durationMin} min</span><span className="flex items-center gap-1.5"><MapPin className="size-4" />{LOCATION_LABELS_PUBLIC[type.location]}</span></p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Votre nom" htmlFor="bk-name" error={errors.name}><Input id="bk-name" autoComplete="name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Votre e-mail" htmlFor="bk-email" error={errors.email}><Input id="bk-email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <Field label="Téléphone / WhatsApp" htmlFor="bk-phone" optional error={errors.phone}><Input id="bk-phone" type="tel" autoComplete="tel" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Un mot pour préparer l'échange ?" htmlFor="bk-note" optional error={errors.note}><Textarea id="bk-note" rows={3} maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          {(problem || errors.startsAt) && <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{problem ?? errors.startsAt}</p>}
          <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto"><CalendarCheck /> Confirmer le rendez-vous</Button>
        </form>
      ) : (
        <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="p-4 sm:p-6">
            {problem && <p role="alert" className="mb-4 rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{problem}</p>}
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold first-letter:uppercase">{monthLabel(shownMonth)}</h2>
              <div className="flex gap-1">
                <Button type="button" variant="outline" size="icon-sm" aria-label="Mois précédent" disabled={shownMonth <= (firstMonth ?? "")} onClick={() => shiftMonth(-1)}><ChevronLeft /></Button>
                <Button type="button" variant="outline" size="icon-sm" aria-label="Mois suivant" disabled={shownMonth >= (lastMonth ?? "")} onClick={() => shiftMonth(1)}><ChevronRight /></Button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">{WEEK.map((w) => <span key={w} className="py-1">{w}</span>)}</div>
            <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Jours disponibles">
              {grid.map((d, i) => d === null ? <span key={`e${i}`} /> : (
                <button key={d} type="button" disabled={!byDay.has(d)} onClick={() => setDay(d)} aria-pressed={day === d} aria-label={byDay.has(d) ? `${longDay(d)}, ${byDay.get(d)!.length} créneaux` : longDay(d)} className={cn("aspect-square rounded-lg text-sm", byDay.has(d) ? (day === d ? "bg-primary font-semibold text-primary-foreground" : "bg-info-soft font-medium text-info-soft-foreground hover:bg-primary hover:text-primary-foreground") : "text-muted-foreground/50")}>{Number(d.slice(8))}</button>
              ))}
            </div>
          </div>
          <div className="border-t p-4 md:border-l md:border-t-0 sm:p-6">
            {day ? (
              <>
                <h3 className="mb-3 text-sm font-medium first-letter:uppercase">{longDay(day)}</h3>
                <ul className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto md:grid-cols-1">
                  {byDay.get(day)!.map((s) => <li key={s}><button type="button" onClick={() => setSlot(s)} className="h-10 w-full rounded-lg border border-primary/30 text-sm font-medium text-primary hover:bg-primary hover:text-primary-foreground">{timeLabel(s, tz)}</button></li>)}
                </ul>
              </>
            ) : <p className="text-sm text-muted-foreground">Choisissez un jour dans le calendrier pour voir les horaires disponibles.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
