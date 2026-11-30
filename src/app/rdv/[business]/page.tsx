import { Clock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PublicShell } from "@/components/booking/public-shell";
import { LOCATION_LABELS_PUBLIC } from "@/lib/booking/labels";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { publicBookingPage } from "@/services/booking.service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prendre rendez-vous", robots: { index: false } };

/** Page publique d'un espace : les rendez-vous proposés. S'il n'y en a qu'un, on va directement au choix du créneau. */
export default async function BookingIndexPage({ params }: { params: Promise<{ business: string }> }) {
  const { business: slug } = await params;
  const page = await read({ booking: slug }, (s) => publicBookingPage(s));
  if (!page) notFound();
  if (page.types.length === 1) redirect(`/rdv/${page.business.slug}/${page.types[0]!.slug}`);
  return (
    <PublicShell business={page.business}>
      <h1 className="font-display text-2xl font-semibold sm:text-3xl">Prendre rendez-vous</h1>
      <p className="mt-1 text-muted-foreground">Choisissez le type d&apos;échange qui vous convient.</p>
      <ul className="mt-6 space-y-3">
        {page.types.map((t) => (
          <li key={t.slug}>
            <Link href={`/rdv/${page.business.slug}/${t.slug}`} className="block rounded-xl border bg-card p-4 transition-colors hover:border-primary/50 sm:p-5">
              <p className="font-display text-lg font-semibold">{t.name}</p>
              {t.description && <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>}
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground"><span className="flex items-center gap-1.5"><Clock className="size-4" />{t.durationMin} min</span><span className="flex items-center gap-1.5"><MapPin className="size-4" />{LOCATION_LABELS_PUBLIC[t.location]}</span></p>
            </Link>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
