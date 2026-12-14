"use client";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { LEAD_STATUS_LABELS, LEAD_STATUS_ORDER } from "@/lib/constants/labels";
import { fmtDate } from "@/lib/utils/dates";
import type { ProfileFilterOption, QuizFilterOption } from "@/services/lead.service";
import type { LeadStatus } from "@/types/domain";

const GROUPS: Array<{ status: QuizFilterOption["status"]; label: string }> = [
  { status: "published", label: "Publiés" },
  { status: "draft", label: "Brouillons" },
  { status: "archived", label: "Archivés" },
];

/**
 * Filtres du CRM : l'état vit dans l'URL (partageable, rechargeable).
 * Les profils étant propres à chaque quiz, le filtre « Profil » ne s'ouvre qu'une fois un quiz choisi, et ne propose que SES profils.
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
  const profile = profiles.find((x) => x.id === sp.get("profile"));
  const status = sp.get("status") as LeadStatus | null;
  const tag = tags.find((x) => x.id === sp.get("tag"));

  // Rappel des filtres actifs : chacun se retire d'un clic (retirer le quiz retire aussi le profil, qui en dépend).
  const chips: Array<{ label: string; clear: Record<string, string> }> = [];
  if (urlQ) chips.push({ label: `« ${urlQ} »`, clear: { q: "" } });
  if (quiz) chips.push({ label: `Quiz : ${quiz.title}`, clear: { quiz: "", profile: "" } });
  if (profile) chips.push({ label: `Profil : ${profile.name}`, clear: { profile: "" } });
  if (status && LEAD_STATUS_LABELS[status]) chips.push({ label: `Statut : ${LEAD_STATUS_LABELS[status]}`, clear: { status: "" } });
  if (tag) chips.push({ label: `Tag : ${tag.name}`, clear: { tag: "" } });
  if (sp.get("from")) chips.push({ label: `Depuis le ${fmtDate(`${sp.get("from")}T12:00:00`)}`, clear: { from: "" } });
  if (sp.get("to")) chips.push({ label: `Jusqu'au ${fmtDate(`${sp.get("to")}T12:00:00`)}`, clear: { to: "" } });
  if (sp.get("multiple") === "1") chips.push({ label: "Plusieurs participations", clear: { multiple: "" } });

  return (
    <div className="space-y-3">
      <form role="search" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }} className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="Rechercher par nom ou email" placeholder="Rechercher par nom ou email…" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q.trim() !== urlQ && set("q", q.trim())} className="pl-9" />
      </form>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1.25fr)_minmax(0,1.25fr)]">
        <Select aria-label="Quiz" value={quizId} onChange={(e) => apply({ quiz: e.target.value, profile: "" })}>
          <option value="">Tous les quiz</option>
          {GROUPS.map((g) => {
            const items = quizzes.filter((x) => x.status === g.status);
            return items.length ? <optgroup key={g.status} label={g.label}>{items.map((x) => <option key={x.id} value={x.id}>{x.title} ({x.leads})</option>)}</optgroup> : null;
          })}
        </Select>
        <Select aria-label="Profil obtenu" value={profile ? profile.id : ""} disabled={!quiz} title={quiz ? undefined : "Les profils sont propres à chaque quiz : choisissez d'abord un quiz."} onChange={(e) => set("profile", e.target.value)} className="disabled:cursor-not-allowed">
          <option value="">{quiz ? "Tous les profils de ce quiz" : "Profil : choisissez d'abord un quiz"}</option>
          {profiles.map((x) => <option key={x.id} value={x.id} disabled={x.leads === 0}>{x.name}{x.removed ? " (supprimé)" : ""} ({x.leads})</option>)}
        </Select>
        <Select aria-label="Statut" value={status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">Tous les statuts</option>{LEAD_STATUS_ORDER.map((x) => <option key={x} value={x}>{LEAD_STATUS_LABELS[x]}</option>)}</Select>
        <Select aria-label="Tag" value={tag ? tag.id : ""} onChange={(e) => set("tag", e.target.value)}><option value="">Tous les tags</option>{tags.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Inscrits du</span><Input type="date" aria-label="Inscrit depuis le" value={sp.get("from") ?? ""} onChange={(e) => set("from", e.target.value)} className="h-9 w-40" /></label>
        <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">au</span><Input type="date" aria-label="Inscrit jusqu'au" value={sp.get("to") ?? ""} onChange={(e) => set("to", e.target.value)} className="h-9 w-40" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sp.get("multiple") === "1"} onChange={(e) => set("multiple", e.target.checked ? "1" : "")} className="size-4 accent-[var(--primary)]" /> Plusieurs participations seulement</label>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filtres actifs">
          {chips.map((c) => (
            <span key={c.label} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-xs">
              <span className="truncate">{c.label}</span>
              <button type="button" aria-label={`Retirer le filtre ${c.label}`} onClick={() => apply(c.clear)} className="rounded-full p-0.5 hover:bg-black/10"><X className="size-3" /></button>
            </span>
          ))}
          <Button variant="ghost" size="sm" onClick={() => router.replace(pathname)}>Tout effacer</Button>
        </div>
      )}
    </div>
  );
}
