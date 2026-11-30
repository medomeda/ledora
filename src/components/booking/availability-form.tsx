"use client";
import { Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveBookingSettingsAction } from "@/actions/appointments";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Switch } from "@/components/ui/input";
import { MAX_RANGES_PER_DAY, WEEKDAYS, WEEKDAY_LABELS } from "@/lib/booking/slots";
import { TIMEZONES, timezoneLabel } from "@/lib/booking/time";
import { fmtDate } from "@/lib/utils/dates";
import type { BookingSettings, TimeRange, WeekdayKey } from "@/types/domain";

type Form = Pick<BookingSettings, "timezone" | "weekly" | "blockedDates" | "minNoticeHours" | "horizonDays">;
const NOTICE = [0, 1, 2, 4, 12, 24, 48, 72];
const HORIZON = [7, 14, 30, 60, 90, 180];
const noticeLabel = (h: number) => (h === 0 ? "Aucun délai" : h < 24 ? `${h} heure${h > 1 ? "s" : ""} avant` : `${h / 24} jour${h > 24 ? "s" : ""} avant`);

/** Jours et horaires d'ouverture, fuseau, délai de prévenance, horizon et jours bloqués. */
export function AvailabilityForm({ initial }: { initial: Form }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<Form>(initial);
  const [saved, setSaved] = useState<Form>(initial);
  const [error, setError] = useState<string | null>(null);
  const [blockDate, setBlockDate] = useState("");
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const setDay = (day: WeekdayKey, ranges: TimeRange[]) => setForm({ ...form, weekly: { ...form.weekly, [day]: ranges } });
  const save = () => start(async () => {
    setError(null);
    const r = await saveBookingSettingsAction(form);
    if (r.ok) { setSaved(form); toast.success("Disponibilités enregistrées."); router.refresh(); } else setError(r.fieldErrors?.weekly ?? r.fieldErrors?.timezone ?? r.error);
  });

  return (
    <form className="space-y-8" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <section aria-labelledby="av-hours">
        <h3 id="av-hours" className="font-display text-base font-semibold">Horaires d&apos;ouverture</h3>
        <p className="mb-3 text-sm text-muted-foreground">Vos prospects ne peuvent réserver que dans ces plages (heure de votre fuseau).</p>
        <ul className="divide-y rounded-xl border">
          {WEEKDAYS.map((day) => {
            const ranges = form.weekly[day];
            const open = ranges.length > 0;
            return (
              <li key={day} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:gap-4 sm:p-4">
                <label className="flex w-36 shrink-0 items-center gap-3 text-sm font-medium"><Switch checked={open} onChange={(e) => setDay(day, e.target.checked ? [{ start: "09:00", end: "17:00" }] : [])} aria-label={`${WEEKDAY_LABELS[day]} : ouvert`} />{WEEKDAY_LABELS[day]}</label>
                <div className="min-w-0 flex-1 space-y-2">
                  {!open && <p className="py-1.5 text-sm text-muted-foreground">Indisponible</p>}
                  {ranges.map((r, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <Input type="time" aria-label={`${WEEKDAY_LABELS[day]}, début de la plage ${i + 1}`} value={r.start} onChange={(e) => setDay(day, ranges.map((x, k) => (k === i ? { ...x, start: e.target.value } : x)))} className="h-9 w-32" />
                      <span aria-hidden className="text-muted-foreground">à</span>
                      <Input type="time" aria-label={`${WEEKDAY_LABELS[day]}, fin de la plage ${i + 1}`} value={r.end} onChange={(e) => setDay(day, ranges.map((x, k) => (k === i ? { ...x, end: e.target.value } : x)))} className="h-9 w-32" />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Supprimer la plage ${i + 1} du ${WEEKDAY_LABELS[day].toLowerCase()}`} onClick={() => setDay(day, ranges.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button>
                    </div>
                  ))}
                  {open && ranges.length < MAX_RANGES_PER_DAY && <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setDay(day, [...ranges, { start: "14:00", end: "17:00" }])}><Plus /> Ajouter une plage</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="av-rules" className="grid gap-4 sm:grid-cols-3">
        <h3 id="av-rules" className="font-display text-base font-semibold sm:col-span-3">Règles de réservation</h3>
        <Field label="Fuseau horaire" htmlFor="av-tz" hint={timezoneLabel(form.timezone)}><Select id="av-tz" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>{[...new Set([form.timezone, ...TIMEZONES])].map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</Select></Field>
        <Field label="Délai de prévenance" htmlFor="av-notice" hint="Le plus proche rendez-vous réservable."><Select id="av-notice" value={form.minNoticeHours} onChange={(e) => setForm({ ...form, minNoticeHours: Number(e.target.value) })}>{[...new Set([...NOTICE, form.minNoticeHours])].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{noticeLabel(h)}</option>)}</Select></Field>
        <Field label="Réservable jusqu'à" htmlFor="av-horizon" hint="Au-delà, le calendrier reste vide."><Select id="av-horizon" value={form.horizonDays} onChange={(e) => setForm({ ...form, horizonDays: Number(e.target.value) })}>{[...new Set([...HORIZON, form.horizonDays])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} jours à l&apos;avance</option>)}</Select></Field>
      </section>

      <section aria-labelledby="av-blocked">
        <h3 id="av-blocked" className="font-display text-base font-semibold">Jours bloqués</h3>
        <p className="mb-3 text-sm text-muted-foreground">Congés, jours fériés : aucun créneau ne sera proposé ces jours-là.</p>
        <div className="flex flex-wrap gap-2">
          <Input type="date" aria-label="Jour à bloquer" value={blockDate} onChange={(e) => setBlockDate(e.target.value)} className="h-9 w-44" />
          <Button type="button" variant="outline" size="sm" disabled={!blockDate || form.blockedDates.includes(blockDate)} onClick={() => { setForm({ ...form, blockedDates: [...form.blockedDates, blockDate].sort() }); setBlockDate(""); }}><Plus /> Bloquer ce jour</Button>
        </div>
        {form.blockedDates.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{form.blockedDates.map((d) => <li key={d} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1.5 text-sm">{fmtDate(`${d}T12:00:00`)}<button type="button" aria-label={`Débloquer le ${fmtDate(`${d}T12:00:00`)}`} className="rounded-full p-1 hover:bg-black/10" onClick={() => setForm({ ...form, blockedDates: form.blockedDates.filter((x) => x !== d) })}><X className="size-3" /></button></li>)}</ul>}
      </section>

      {error && <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{error}</p>}
      <div className="flex items-center gap-3"><Button type="submit" loading={pending} disabled={!dirty}>Enregistrer les disponibilités</Button>{dirty && !pending && <span className="text-sm text-muted-foreground">Modifications non enregistrées</span>}</div>
    </form>
  );
}
