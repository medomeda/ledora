import type { ReactNode } from "react";
import { BusinessForm } from "@/components/forms/business-form";
import { OffersForm } from "@/components/forms/offers-form";
import { InstantTabs } from "@/components/layout/instant-tabs";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth/session";
import { guard } from "@/lib/auth/guard";
import { ctxFor } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { siteUrl } from "@/lib/site";
import { listTypes } from "@/services/booking.service";
import { getBusiness } from "@/services/business.service";

/**
 * Les deux onglets sont rendus ensemble ici (une seule lecture) et basculent côté navigateur sans rechargement :
 * les pages `/business` et `/business/offers` ne servent plus que d'adresses (liens directs, actualisation, retour arrière).
 */
export default async function BusinessLayout({ children }: { children: ReactNode }) {
  const user = await requireUser("/business");
  const { business, hasBookingPage } = await guard(() => read({ user: user.id }, (s) => ({ business: getBusiness(s, ctxFor(user.id)), hasBookingPage: listTypes(s, ctxFor(user.id)).some((t) => t.active) })));
  return (
    <div className="max-w-3xl">
      <PageHeader title="Mon Business" description="Votre activité et vos offres. Ces informations personnalisent vos quiz publics et nourrissent les propositions de l'IA." />
      <InstantTabs
        label="Mon Business"
        tabs={[
          {
            href: "/business", label: "Informations", title: "Mon Business — Informations",
            content: (
              <Card>
                <CardHeader><div><CardTitle>Informations de l&apos;activité</CardTitle><CardDescription>Qui vous êtes et comment vous contacter.</CardDescription></div></CardHeader>
                <CardBody className="sm:p-7"><BusinessForm business={business} mode="full" bookingPage={hasBookingPage ? `${siteUrl()}/rdv/${business.slug}` : null} /></CardBody>
              </Card>
            ),
          },
          {
            href: "/business/offers", label: "Offres et services", title: "Mon Business — Offres et services",
            content: (
              <Card>
                <CardHeader><div><CardTitle>Offres et services</CardTitle><CardDescription>Ce que vous proposez à vos prospects (jusqu&apos;à 10). L&apos;IA s&apos;en sert pour proposer des appels à l&apos;action pertinents.</CardDescription></div></CardHeader>
                <CardBody className="sm:p-7"><OffersForm initial={business.offers} /></CardBody>
              </Card>
            ),
          },
        ]}
      />
      {children}
    </div>
  );
}
