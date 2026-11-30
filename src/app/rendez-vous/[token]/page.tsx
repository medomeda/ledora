import { CalendarPlus, CheckCircle2, Clock, MapPin, XCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestCancel } from "@/components/booking/guest-cancel";
import { PublicShell } from "@/components/booking/public-shell";
import { Button } from "@/components/ui/button";
import { LOCATION_LABELS_PUBLIC } from "@/lib/booking/labels";
import { formatLong } from "@/lib/booking/time";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { guestAppointment } from "@/services/booking.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Votre rendez-vous", robots: { index: false, follow: false } };

/** Page privée du visiteur (le jeton secret est dans l'adresse) : confirmation, ajout à l'agenda, annulation. */
export default async function GuestAppointmentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const now = new Date();
  const a = await read({ appointmentToken: token }, (s) => { const view = guestAppointment(s, token, now); const b = s.businesses[0]; return view && b ? { view, business: { name: b.name, logoUrl: b.logoUrl } } : null; });
  if (!a) notFound();
  const { view: v, business } = a;
  const cancelled = v.status === "cancelled";
  return (
    <PublicShell business={business}>
      <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
        {cancelled ? <XCircle className="size-10 text-destructive" aria-hidden /> : <CheckCircle2 className="size-10 text-success" aria-hidden />}
        <h1 className="mt-3 font-display text-2xl font-semibold sm:text-3xl">{cancelled ? "Rendez-vous annulé" : "Rendez-vous confirmé"}</h1>
        <p className="mt-1 text-muted-foreground">{cancelled ? "Ce rendez-vous a été annulé. Le créneau est de nouveau libre pour d'autres personnes." : `Merci ${v.guestName.split(" ")[0]}, un e-mail de confirmation vous a été envoyé.`}</p>

        <div className="mt-6 rounded-xl bg-muted p-4">
          <p className="font-medium">{v.typeName}</p>
          <p className={`mt-1 text-lg font-semibold first-letter:uppercase ${cancelled ? "line-through opacity-60" : ""}`}>{formatLong(v.startsAt, v.guestTimezone)}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"><span className="flex items-center gap-1.5"><Clock className="size-4" />{v.durationMin} min</span><span className="flex items-center gap-1.5"><MapPin className="size-4" />{LOCATION_LABELS_PUBLIC[v.location]}</span></p>
          <p className="mt-1 text-xs text-muted-foreground">Heure affichée : {v.guestTimezone.replace(/_/g, " ")}</p>
          {v.locationDetail && <p className="mt-3 break-words text-sm"><span className="font-medium">{v.location === "video" ? "Lien : " : v.location === "in_person" ? "Adresse : " : "Détail : "}</span>{/^https?:\/\//.test(v.locationDetail) ? <a href={v.locationDetail} target="_blank" rel="noopener noreferrer" className="underline">{v.locationDetail}</a> : v.locationDetail}</p>}
        </div>

        {!cancelled && (
          <div className="mt-6 flex flex-wrap items-start gap-3">
            <Button asChild><a href={`/rendez-vous/${token}/calendrier`}><CalendarPlus /> Ajouter à mon agenda</a></Button>
            {v.canCancel && <GuestCancel token={token} />}
          </div>
        )}
        {cancelled && <Button asChild className="mt-6"><a href={`/rdv/${v.businessSlug}`}>Choisir un autre créneau</a></Button>}
      </div>
    </PublicShell>
  );
}
