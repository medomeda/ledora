import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/actions/_shared";
import "@/server/bootstrap";
import { publicCancelSchema } from "@/lib/validations";
import { mailBookingCancelled } from "@/server/booking-mail";
import { tx } from "@/server/db/store";
import { AppError } from "@/server/errors";
import { cancelByGuest } from "@/services/booking.service";

/** Annulation d'un rendez-vous par le visiteur, avec le jeton secret de son lien. */
export const dynamic = "force-dynamic";

const STATUS: Record<AppError["code"], number> = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, INVALID_STATE: 409, QUOTA: 429, RATE_LIMIT: 429 };

export async function POST(req: NextRequest) {
  const ip = process.env.TRUST_PROXY === "1" ? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown" : "local";
  if (!rateLimit(`rdv-cancel:${ip}`, 10, 10 * 60_000)) return NextResponse.json({ error: "Trop de tentatives. Réessayez dans quelques minutes." }, { status: 429 });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Requête invalide." }, { status: 400 }); }
  const parsed = publicCancelSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Lien invalide." }, { status: 422 });
  try {
    const result = await tx({ appointmentToken: parsed.data.token }, (s) => cancelByGuest(s, parsed.data.token, new Date()));
    await mailBookingCancelled(result, "guest");
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ error: err.message }, { status: STATUS[err.code] });
    console.error("[rdv-public] erreur inattendue", err);
    return NextResponse.json({ error: "Une erreur est survenue. Réessayez dans un instant." }, { status: 500 });
  }
}
