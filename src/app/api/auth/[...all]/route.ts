import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import "@/server/bootstrap";

export const dynamic = "force-dynamic";

/**
 * Points d'entrée HTTP de Better Auth (/api/auth/*). L'application appelle Better Auth CÔTÉ SERVEUR (Server Actions) pour la
 * connexion, la réinitialisation et le changement de mot de passe : ces routes ne sont donc pas exposées. Sinon, on pourrait se
 * connecter en contournant l'anti force brute, le journal des connexions et la politique de session de l'application.
 * Seule la confirmation d'adresse par lien (GET /api/auth/verify-email) reste ouverte.
 */
const ALLOWED: Record<string, Array<"GET" | "POST">> = { "verify-email": ["GET"] };

async function handler(req: NextRequest, method: "GET" | "POST") {
  const route = new URL(req.url).pathname.replace(/^\/api\/auth\/?/, "").replace(/\/$/, "");
  if (!ALLOWED[route]?.includes(method)) return NextResponse.json({ error: "Introuvable." }, { status: 404 });
  return toNextJsHandler(await getAuth())[method](req);
}
export const GET = (req: NextRequest) => handler(req, "GET");
export const POST = (req: NextRequest) => handler(req, "POST");
