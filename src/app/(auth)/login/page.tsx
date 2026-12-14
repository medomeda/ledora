import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/forms/auth-forms";
import { customAdmin, isDemoMode } from "@/lib/demo";
import { isStaff } from "@/lib/permissions/staff";
import { getSession } from "@/lib/auth/session";
import { safeNext } from "@/actions/_shared";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; expired?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  if (session) redirect(safeNext(sp.next, isStaff(session.role) ? "/admin" : "/dashboard"));
  return (
    <>
      <h1 className="font-display text-3xl font-semibold">Bon retour</h1>
      <p className="mb-8 mt-2 text-sm text-muted-foreground">Connectez-vous pour retrouver vos quiz et vos prospects.</p>
      <LoginForm next={sp.next ? safeNext(sp.next) : undefined} reset={sp.reset === "1"} expired={sp.expired === "1"} showDemo={isDemoMode()} showDemoAdmin={!customAdmin()} />
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Pas encore de compte ? <Link href="/register" className="font-medium text-foreground underline underline-offset-4">Créer mon espace</Link>
      </p>
    </>
  );
}
