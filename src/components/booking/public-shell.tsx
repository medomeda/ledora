import type { ReactNode } from "react";

/** Cadre commun des pages publiques de rendez-vous : l'identité de l'entrepreneur d'abord, Leadora discret en pied de page. */
export function PublicShell({ business, children }: { business: { name: string; logoUrl: string | null }; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/40">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:py-12">
        <header className="mb-6 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {business.logoUrl ? <img src={business.logoUrl} alt="" className="size-12 rounded-full border bg-card object-cover" /> : <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-primary font-display text-lg font-semibold text-primary-foreground">{business.name.slice(0, 1).toUpperCase()}</span>}
          <p className="font-display text-lg font-semibold">{business.name}</p>
        </header>
        {children}
        <footer className="mt-10 text-center text-xs text-muted-foreground">Rendez-vous propulsés par Leadora</footer>
      </main>
    </div>
  );
}
