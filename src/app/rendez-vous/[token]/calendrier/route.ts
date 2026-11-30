import { NextResponse, type NextRequest } from "next/server";
import { buildIcs } from "@/lib/booking/ics";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { LOCATION_LABELS } from "@/services/booking.service";

/** Fichier de calendrier (.ics) d'un rendez-vous, réservé à qui connaît le jeton secret. */
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await read({ appointmentToken: token }, (s) => {
    const a = s.appointments.find((x) => x.cancelToken === token);
    const t = a && s.appointmentTypes.find((x) => x.id === a.typeId);
    const b = a && s.businesses.find((x) => x.id === a.businessId);
    return a && t && b ? { a, t, b } : null;
  });
  if (!data) return new NextResponse("Rendez-vous introuvable.", { status: 404 });
  const { a, t, b } = data;
  const ics = buildIcs({ uid: a.id, start: new Date(a.startsAt), end: new Date(a.endsAt), title: `${t.name} — ${b.name}`, description: `${LOCATION_LABELS[t.location]}${t.locationDetail ? ` : ${t.locationDetail}` : ""}`, location: t.locationDetail, cancelled: a.status === "cancelled" });
  return new NextResponse(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="rendez-vous.ics"', "Cache-Control": "private, no-store" } });
}
