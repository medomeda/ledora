import { Clock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingFlow } from "@/components/booking/booking-flow";
import { PublicShell } from "@/components/booking/public-shell";
import { LOCATION_LABELS_PUBLIC } from "@/lib/booking/labels";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { publicAvailability } from "@/services/booking.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choisir un créneau", robots: { index: false } };

export default async function BookingTypePage({ params }: { params: Promise<{ business: string; type: string }> }) {
  const { business: slug, type: typeSlug } = await params;
  const a = await read({ booking: slug }, (s) => publicAvailability(s, typeSlug, new Date()));
  if (!a) notFound();
  return (
    <PublicShell business={a.business}>
      <Link href={`/rdv/${a.business.slug}`} className="mb-3 inline-block text-sm text-muted-foreground hover:text-foreground">← Tous les rendez-vous</Link>
      <h1 className="font-display text-2xl font-semibold sm:text-3xl">{a.type.name}</h1>
      {a.type.description && <p className="mt-1 text-muted-foreground">{a.type.description}</p>}
      <p className="mb-6 mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"><span className="flex items-center gap-1.5"><Clock className="size-4" />{a.type.durationMin} min</span><span className="flex items-center gap-1.5"><MapPin className="size-4" />{LOCATION_LABELS_PUBLIC[a.type.location]}</span></p>
      <BookingFlow businessSlug={a.business.slug} typeSlug={a.type.slug} type={a.type} slots={a.slots} businessTimezone={a.timezone} />
    </PublicShell>
  );
}
