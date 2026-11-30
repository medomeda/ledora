"use client";
import { CalendarX2, Check, Mail, MessageCircle, UserX, Video, Phone, MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cancelAppointmentAction, setAppointmentOutcomeAction } from "@/actions/appointments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import { formatLong } from "@/lib/booking/time";
import { whatsappLink } from "@/lib/crm/messages";
import { cn } from "@/lib/utils/cn";
import type { AppointmentRow, AppointmentsOverview } from "@/services/booking.service";

const TABS = [{ id: "upcoming", label: "À venir" }, { id: "past", label: "Passés" }, { id: "cancelled", label: "Annulés" }] as const;
const PLACE_ICON = { video: Video, phone: Phone, in_person: MapPin, whatsapp: MessageCircle } as const;

/** Liste des rendez-vous (à venir, passés, annulés). Les heures sont celles de l'entrepreneur. */
export function AppointmentsList({ data }: { data: AppointmentsOverview }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("upcoming");
  const toTreat = data.past.filter((a) => a.needsOutcome).length;
  const rows = data[tab];
  return (
    <div>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Rendez-vous">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", tab === t.id ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")}>
            {t.label}<span className={cn("rounded-full px-1.5 text-xs tabular-nums", tab === t.id ? "bg-primary-foreground/20" : t.id === "past" && toTreat > 0 ? "bg-accent text-primary" : "bg-muted text-muted-foreground")}>{t.id === "past" && toTreat > 0 ? `${toTreat} à renseigner` : data[t.id].length}</span>
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <Card><EmptyState icon={CalendarX2} title={tab === "upcoming" ? "Aucun rendez-vous à venir" : tab === "past" ? "Aucun rendez-vous passé" : "Aucun rendez-vous annulé"} description={tab === "upcoming" ? "Partagez votre lien de réservation (onglet « Types de rendez-vous ») : les rendez-vous pris apparaîtront ici." : "Rien à afficher pour l'instant."} /></Card>
      ) : (
        <ul className="space-y-3">{rows.map((a) => <li key={a.id}><AppointmentCard a={a} tz={data.timezone} /></li>)}</ul>
      )}
    </div>
  );
}

function AppointmentCard({ a, tz }: { a: AppointmentRow; tz: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const Place = PLACE_ICON[a.location];
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => { const r = await fn(); if (r.ok) { toast.success(ok); setConfirm(false); router.refresh(); } else toast.error(r.error); });
  const upcoming = a.status === "confirmed" && !a.needsOutcome;
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("font-display text-base font-semibold first-letter:uppercase", a.status === "cancelled" && "line-through opacity-60")}>{formatLong(a.startsAt, tz)}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"><span>{a.typeName}</span><span className="flex items-center gap-1"><Place className="size-3.5" aria-hidden />{a.locationDetail || "—"}</span></p>
        </div>
        {a.status === "completed" ? <Badge tone="success">Tenu</Badge> : a.status === "no_show" ? <Badge tone="neutral">Absent</Badge> : a.status === "cancelled" ? <Badge tone="danger">Annulé</Badge> : a.needsOutcome ? <Badge tone="warning">À renseigner</Badge> : <Badge tone="info">Confirmé</Badge>}
      </div>
      <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
        <p className="font-medium">{a.leadId ? <Link href={`/crm/${a.leadId}`} className="hover:underline">{a.guestName}</Link> : a.guestName}</p>
        <p className="break-all text-muted-foreground">{a.guestEmail}{a.guestPhone ? ` · ${a.guestPhone}` : ""}</p>
        {a.guestNote && <p className="mt-1 break-words text-muted-foreground">« {a.guestNote} »</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {a.guestPhone && <Button asChild size="sm" variant="outline"><a href={whatsappLink(a.guestPhone, `Bonjour ${a.guestName.split(" ")[0]}, `)} target="_blank" rel="noopener noreferrer"><MessageCircle /> WhatsApp</a></Button>}
        <Button asChild size="sm" variant="outline"><a href={`mailto:${a.guestEmail}`}><Mail /> E-mail</a></Button>
        {a.needsOutcome && <>
          <Button size="sm" loading={pending} onClick={() => run(() => setAppointmentOutcomeAction({ appointmentId: a.id, status: "completed" }), "Rendez-vous marqué comme tenu.")}><Check /> Tenu</Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setAppointmentOutcomeAction({ appointmentId: a.id, status: "no_show" }), "Rendez-vous marqué comme absent.")}><UserX /> Absent</Button>
        </>}
        {upcoming && <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>Annuler</Button>}
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Annuler ce rendez-vous ?" description={`${a.guestName} sera prévenu par e-mail et le créneau sera libéré.`} confirmLabel="Annuler le rendez-vous" destructive loading={pending} onConfirm={() => run(() => cancelAppointmentAction({ appointmentId: a.id }), "Rendez-vous annulé.")} />
    </Card>
  );
}
