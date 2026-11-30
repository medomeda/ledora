import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/actions/_shared";
import "@/server/bootstrap";
import { publicBookingSchema } from "@/lib/validations";
import { normalizeEmail } from "@/lib/utils/text";
import { mailBookingConfirmed } from "@/server/booking-mail";
import { tx } from "@/server/db/store";
import { AppError } from "@/server/errors";
import { bookAppointment } from "@/services/booking.service";

/**
 * Réservation PUBLIQUE d'un rendez-vous (aucune session). Entrée validée par Zod et limitée en fréquence par IP ; le créneau demandé
 * est revérifié côté serveur contre les disponibilités actuelles (voir booking.service).
 */
export const dynamic = "force-dynamic";

const STATUS: Record<AppError["code"], number> = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, INVALID_STATE: 409, QUOTA: 429, RATE_LIMIT: 429 };

function clientIp(req: NextRequest): string {
  if (process.env.TRUST_PROXY === "1") return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return "local";
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ business: string; type: string }> }) {
  const { business, type } = await params;
  const ip = clientIp(req);
  if (!rateLimit(`rdv:${ip}:${business}`, 10, 10 * 60_000)) return NextResponse.json({ error: "Trop de tentatives. Réessayez dans quelques minutes." }, { status: 429 });
  if (Number(req.headers.get("content-length") ?? 0) > 10_000) return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Requête invalide." }, { status: 400 }); }
  const parsed = publicBookingSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[issue.path.length - 1] ?? "_")] ??= issue.message;
    return NextResponse.json({ error: "Certains champs sont invalides.", fieldErrors }, { status: 422 });
  }
  try {
    const result = await tx({ booking: business, email: normalizeEmail(parsed.data.email) }, (s) => bookAppointment(s, type, parsed.data, new Date()));
    await mailBookingConfirmed(result);
    return NextResponse.json({ token: result.appointment.cancelToken });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ error: err.message, fieldErrors: err.fieldErrors }, { status: STATUS[err.code] });
    console.error("[rdv-public] erreur inattendue", err);
    return NextResponse.json({ error: "Une erreur est survenue. Réessayez dans un instant." }, { status: 500 });
  }
}
