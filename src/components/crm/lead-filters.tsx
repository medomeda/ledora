"use client";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { LEAD_STATUS_LABELS, LEAD_STATUS_ORDER } from "@/lib/constants/labels";
import type { ProfileFilterOption, QuizFilterOption } from "@/services/lead.service";

const GROUPS: Array<{ status: QuizFilterOption["status"]; label: string }> = [
  { status: "published", label: "Publiés" },
  { status: "draft", label: "Brouillons" },
  { status: "archived", label: "Archivés" },
];

const PERIODS = [
  { days: "7", label: "7 derniers jours" },
  { days: "30", label: "30 derniers jours" },
  { days: "90", label: "90 derniers jours" },
];

/** Date du jour moins n jours, au format AAAA-MM-JJ (heure locale). */
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const FILTER_KEYS = ["q", "quiz", "profile", "status", "tag", "from", "to", "multiple"];

/**
 * Filtres du CRM sur une seule ligne ; l'état vit dans l'URL (partageable, rechargeable).
 * Les profils étant propres à chaque quiz, le filtre « Profil » n'apparaît qu'une fois un quiz choisi.
 */
export function LeadFilters({ quizzes, profiles, tags }: { quizzes: QuizFilterOption[]; profiles: ProfileFilterOption[]; tags: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const urlQ = sp.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const [seen, setSeen] = useState(urlQ);
  // Resynchronise le champ quand l'URL change (réinitialisation des filtres) sans effet.
  if (seen !== urlQ) { setSeen(urlQ); setQ(urlQ); }

  const apply = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    next.delete("page");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  };
  const set = (key: string, value: string) => apply({ [key]: value });

  const quizId = sp.get("quiz") ?? "";
  const quiz = quizzes.find((x) => x.id === quizId);
  const profileId = profiles.some((x) => x.id === sp.get("profile")) ? sp.get("profile")! : "";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  // La période choisie se retrouve depuis la date de début ; une plage saisie autrement reste affichée comme « personnalisée ».
  const period = !from && !to ? "" : (!to && PERIODS.find((p) => daysAgo(Number(p.days)) === from)?.days) || "custom";
  const active = FILTER_KEYS.some((k) => sp.get(k));

  return (
    <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      <form role="search" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }} className="relative col-span-2 min-w-48 sm:flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Rechercher par nom ou email" placeholder="Nom ou email…" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q.trim() !== urlQ && set("q", q.trim())} className="pl-9" />
      </form>
      <Select aria-label="Quiz" value={quizId} onChange={(e) => apply({ quiz: e.target.value, profile: "" })} className="sm:w-auto sm:max-w-64">
        <option value="">Tous les quiz</option>
        {GROUPS.map((g) => {
          const items = quizzes.filter((x) => x.status === g.status);
          return items.length ? <optgroup key={g.status} label={g.label}>{items.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup> : null;
        })}
      </Select>
      {quiz && (
        <Select aria-label="Profil obtenu" value={profileId} onChange={(e) => set("profile", e.target.value)} className="sm:w-auto">
          <option value="">Tous les profils</option>
          {profiles.map((x) => <option key={x.id} value={x.id} disabled={x.leads === 0}>{x.name}{x.removed ? " (supprimé)" : ""} ({x.leads})</option>)}
        </Select>
      )}
      <Select aria-label="Statut" value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="sm:w-auto">
        <option value="">Tous les statuts</option>
        {LEAD_STATUS_ORDER.map((x) => <option key={x} value={x}>{LEAD_STATUS_LABELS[x]}</option>)}
      </Select>
      {tags.length > 0 && (
        <Select aria-label="Tag" value={tags.some((x) => x.id === sp.get("tag")) ? sp.get("tag")! : ""} onChange={(e) => set("tag", e.target.value)} className="sm:w-auto sm:max-w-44">
          <option value="">Tous les tags</option>
          {tags.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select>
      )}
      <Select aria-label="Période d'inscription" value={period} onChange={(e) => e.target.value !== "custom" && apply({ from: e.target.value ? daysAgo(Number(e.target.value)) : "", to: "" })} className="sm:w-auto">
        <option value="">Toutes les dates</option>
        {PERIODS.map((p) => <option key={p.days} value={p.days}>{p.label}</option>)}
        {period === "custom" && <option value="custom">Période personnalisée</option>}
      </Select>
      <label className="flex h-10 items-center gap-2 px-1 text-sm whitespace-nowrap">
        <input type="checkbox" checked={sp.get("multiple") === "1"} onChange={(e) => set("multiple", e.target.checked ? "1" : "")} className="size-4 accent-[var(--primary)]" />
        Plusieurs participations
      </label>
      {active && <Button variant="ghost" size="sm" onClick={() => router.replace(pathname)}><X /> Effacer</Button>}
    </div>
  );
}
