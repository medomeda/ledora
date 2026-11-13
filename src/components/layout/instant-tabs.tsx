"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface InstantTab { href: string; label: string; title: string; content: ReactNode }

/**
 * Onglets sans rechargement : le contenu de tous les onglets est rendu une seule fois par le serveur (dans la mise en page),
 * puis le clic ne fait qu'afficher l'un et masquer l'autre. Aucune requête, aucun remplacement de contenu : pas de scintillement.
 * Chaque onglet garde son adresse (l'URL est mise à jour sans navigation ; un clic avec Ctrl/⌘ ou un lien partagé fonctionnent normalement),
 * et les saisies d'un onglet sont conservées quand on passe à l'autre.
 */
export function InstantTabs({ tabs, label }: { tabs: InstantTab[]; label: string }) {
  const pathname = usePathname();
  const [current, setCurrent] = useState(pathname);
  const [seen, setSeen] = useState(pathname);
  // Navigation venue d'ailleurs (lien du menu, adresse directe) : l'adresse du routeur reprend la main.
  if (seen !== pathname) { setSeen(pathname); setCurrent(pathname); }
  // Retour / avant du navigateur : on suit l'adresse réelle (l'URL est modifiée par pushState, hors du routeur).
  useEffect(() => {
    const sync = () => setCurrent(window.location.pathname);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const active = tabs.find((t) => t.href === current) ?? tabs[0]!;

  useEffect(() => { document.title = `${active.title} · Leadora`; }, [active.title]);

  function onClick(e: React.MouseEvent<HTMLAnchorElement>, t: InstantTab) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // ouverture dans un nouvel onglet : comportement normal
    e.preventDefault();
    if (t.href === active.href) return;
    setCurrent(t.href);
    window.history.pushState(null, "", t.href);
  }

  return (
    <>
      <nav aria-label={label} className="mb-6 border-b">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <li key={t.href}>
              <a href={t.href} onClick={(e) => onClick(e, t)} aria-current={active.href === t.href ? "page" : undefined} className={cn("flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium", active.href === t.href ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{t.label}</a>
            </li>
          ))}
        </ul>
      </nav>
      {tabs.map((t) => <div key={t.href} hidden={active.href !== t.href}>{t.content}</div>)}
    </>
  );
}
