"use client";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { improveTextAction } from "@/actions/ai";
import { useFeatures } from "@/components/layout/features-context";
import { cn } from "@/lib/utils/cn";
import type { ImproveKind } from "@/services/ai/types";

/**
 * « Améliorer avec l'IA » : une icône discrète dans le coin du champ (à poser juste APRÈS le champ). Un clic propose 3 reformulations
 * dans une petite fenêtre flottante ; l'utilisateur choisit (ou ignore). Rien n'est appliqué automatiquement.
 * Le champ doit prévoir un peu de marge à droite (`pr-10`) pour que le texte ne passe pas sous l'icône.
 */
export function ImproveButton({ kind, value, onApply, label = "Améliorer avec l'IA", multiline = false }: { kind: ImproveKind; value: string; onApply: (text: string) => void; label?: string; /** Champ de plusieurs lignes : l'icône se décale pour laisser la poignée de redimensionnement. */ multiline?: boolean }) {
  const [variants, setVariants] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const open = variants !== null || error !== null;
  const close = () => { setVariants(null); setError(null); };

  // Ferme au clic ailleurs et à Échap.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!useFeatures().ai) return null;
  const run = () => start(async () => {
    close();
    const r = await improveTextAction({ kind, text: value });
    if (r.ok) setVariants(r.data.variants); else setError(r.error);
  });

  // Conteneur de hauteur nulle collé sous le champ : l'icône « remonte » dans son coin inférieur droit sans rien déplacer.
  return (
    <div ref={box} className="relative !mt-0 h-0">
      <button type="button" onClick={open ? close : run} disabled={!value.trim() || pending} aria-label={label} title={label} aria-expanded={open} className={cn("absolute top-0 z-10 flex size-7 -translate-y-[calc(100%+0.375rem)] items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-accent-soft hover:text-accent-soft-foreground focus-visible:text-foreground disabled:pointer-events-none disabled:opacity-40", multiline ? "right-6" : "right-1.5", open && "bg-accent-soft text-accent-soft-foreground")}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className="absolute inset-x-0 top-2 z-30 rounded-xl border bg-card p-1.5 shadow-lg">
          {error ? (
            <p role="alert" className="px-2.5 py-2 text-sm text-destructive">{error}</p>
          ) : (
            <>
              <div className="flex items-center justify-between px-2.5 py-1 text-xs text-muted-foreground"><span>Choisissez une reformulation</span><button type="button" onClick={close} aria-label="Fermer les suggestions" className="rounded p-0.5 hover:bg-muted"><X className="size-3.5" /></button></div>
              <ul>
                {variants!.map((v, i) => (
                  <li key={i}><button type="button" onClick={() => { onApply(v); close(); }} className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted"><Check className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />{v}</button></li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
