import type { ReactNode } from "react";
import { AppointmentsList } from "@/components/booking/appointments-list";
import { AvailabilityForm } from "@/components/booking/availability-form";
import { TypesManager } from "@/components/booking/types-manager";
import { InstantTabs } from "@/components/layout/instant-tabs";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { guard } from "@/lib/auth/guard";
import { requireUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/site";
import { ctxFor, requireBusiness } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { listAppointments, listTypes, settingsOf } from "@/services/booking.service";

/** Les trois onglets sont rendus ensemble (une seule lecture) et basculent sans rechargement ; les pages ne portent que l'adresse. */
export default async function AppointmentsLayout({ children }: { children: ReactNode }) {
  const user = await requireUser("/appointments");
  const ctx = ctxFor(user.id);
  const data = await guard(() => read({ user: user.id }, (s) => { const b = requireBusiness(s, ctx); return { appointments: listAppointments(s, ctx), types: listTypes(s, ctx), settings: settingsOf(s, b.id, ctx.now), businessSlug: b.slug }; }));
  const { settings } = data;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Rendez-vous" description="Laissez vos prospects réserver un créneau dans votre agenda, sans échange d'e-mails." />
      <InstantTabs
        label="Rendez-vous"
        tabs={[
          { href: "/appointments", label: `Rendez-vous${data.appointments.upcoming.length ? ` (${data.appointments.upcoming.length})` : ""}`, title: "Rendez-vous", content: <AppointmentsList data={data.appointments} /> },
          { href: "/appointments/types", label: "Types de rendez-vous", title: "Rendez-vous — Types", content: <TypesManager types={data.types} origin={siteUrl()} businessSlug={data.businessSlug} /> },
          {
            href: "/appointments/availability", label: "Disponibilités", title: "Rendez-vous — Disponibilités",
            content: <Card><CardHeader><div><CardTitle>Vos disponibilités</CardTitle><CardDescription>Quand vos prospects peuvent réserver.</CardDescription></div></CardHeader><CardBody className="sm:p-7"><AvailabilityForm initial={{ timezone: settings.timezone, weekly: settings.weekly, blockedDates: settings.blockedDates, minNoticeHours: settings.minNoticeHours, horizonDays: settings.horizonDays }} /></CardBody></Card>,
          },
        ]}
      />
      {children}
    </div>
  );
}
