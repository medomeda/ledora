"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { StepProps } from "@/components/quiz/quiz-builder";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { PROFILE_COLORS, profileColor } from "@/lib/constants/profile-colors";
import { blankProfile } from "@/lib/quiz/factory";
import { cn } from "@/lib/utils/cn";
import { WheelDomainsEditor } from "@/components/quiz/steps/wheel-editors";
import { Select } from "@/components/ui/input";
import { DEFAULT_WHEEL } from "@/services/scoring.service";
import type { QuizConfig } from "@/types/domain";

/** En cas d'égalité, le profil placé le plus haut l'emporte : la priorité découle de l'ordre de la liste. */
export const normalizePriorities = (c: QuizConfig) => c.profiles.forEach((p, i) => (p.priority = c.profiles.length - i));

/** Étape 2 : quels résultats sont possibles ? Une liste simple de profils ; le détail du diagnostic se rédige à l'étape Résultats. */
export function ProfilesStep({ config, update, bookingUrl, goTo }: StepProps) {
  const ranges = config.scoringMode === "ranges";
  const wheel = config.scoringMode === "wheel";

  const add = (name = "") => {
    const p = blankProfile(name);
    p.ctaUrl = bookingUrl;
    p.color = PROFILE_COLORS.find((c) => !config.profiles.some((x, i) => profileColor(x, i) === c)) ?? PROFILE_COLORS[config.profiles.length % PROFILE_COLORS.length];
    update((c) => { c.profiles.push(p); normalizePriorities(c); });
  };
  const move = (from: number, to: number) => update((c) => { if (to < 0 || to >= c.profiles.length) return; const [p] = c.profiles.splice(from, 1); c.profiles.splice(to, 0, p!); normalizePriorities(c); });
  const remove = (i: number) => update((c) => { const id = c.profiles[i]!.id; c.profiles.splice(i, 1); c.questions.forEach((q) => q.options.forEach((o) => (o.profilePoints = o.profilePoints.filter((x) => x.profileId !== id)))); normalizePriorities(c); });

  return (
    <div className="space-y-6">
      {wheel && <WheelDomainsEditor config={config} update={update} />}
      <div className={wheel ? "border-t pt-6" : undefined}>
        <h2 className="font-display text-xl font-semibold">{wheel ? "Un profil par domaine" : "Quels résultats sont possibles ?"}</h2>
        {wheel ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Associez un profil à chaque domaine. Le participant reçoit le profil de son domaine {(config.wheel?.pick ?? "weakest") === "weakest" ? "le plus faible (là où votre accompagnement aura le plus d'effet)" : "le plus fort"}, avec sa roue complète.</p> : <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Un <strong className="font-medium text-foreground">profil</strong>, c&apos;est le portrait que le participant découvre à la fin du quiz : « voici qui vous êtes, voici ce qu&apos;il vous faut ». Chaque participant reçoit <strong className="font-medium text-foreground">un seul</strong> profil, celui que ses réponses désignent le plus.</p>}
      </div>

      {!wheel && <ProfilesExplainer />}

      {config.profiles.length === 0 ? (
        <Card><EmptyState icon={Plus} title="Aucun profil pour l'instant" description="Ajoutez votre premier profil. Vous le relierez aux réponses à l'étape suivante, puis vous rédigerez son diagnostic à l'étape Résultats." action={<Button onClick={() => add()}><Plus /> Ajouter un profil</Button>} /></Card>
      ) : (
        <>
          <ol className="space-y-3">
            {config.profiles.map((p, i) => (
              <li key={p.id} className="flex items-start gap-3 rounded-xl border bg-card p-3 sm:p-4">
                <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: profileColor(p, i) }} aria-hidden>{i + 1}</span>
                <div className="min-w-0 flex-1 space-y-2">
                  <Input aria-label={`Nom du profil ${i + 1}`} value={p.name} maxLength={80} placeholder="Nom du profil, par exemple « Débutant motivé »" onChange={(e) => update((c) => void (c.profiles[i]!.name = e.target.value))} className="font-medium" />
                  <Input aria-label={`Description du profil ${i + 1}`} value={p.description} maxLength={400} placeholder="En une phrase : à qui ressemble ce profil ? (facultatif)" onChange={(e) => update((c) => void (c.profiles[i]!.description = e.target.value))} />
                  {wheel && (
                    <Select aria-label={`Domaine du profil ${i + 1}`} value={p.domainId ?? ""} onChange={(e) => update((c) => { const x = c.profiles[i]!; if (e.target.value) x.domainId = e.target.value; else delete x.domainId; })} className={cn("h-9", !p.domainId && "border-destructive")}>
                      <option value="">Domaine associé…</option>
                      {(config.domains ?? []).map((d) => <option key={d.id} value={d.id}>{d.name || "Domaine sans nom"}</option>)}
                    </Select>
                  )}
                </div>
                <div className="flex shrink-0 flex-col">
                  <Button variant="ghost" size="icon-sm" aria-label={`Monter le profil ${p.name || i + 1}`} disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Descendre le profil ${p.name || i + 1}`} disabled={i === config.profiles.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Supprimer le profil ${p.name || i + 1}`} onClick={() => remove(i)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ol>
          {!ranges && !wheel && config.profiles.length > 1 && <p className="text-xs text-muted-foreground">En cas d&apos;égalité, le profil placé le plus haut de la liste l&apos;emporte.</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {config.profiles.length < 8 ? <Button onClick={() => add()} variant="outline"><Plus /> Ajouter un profil</Button> : <span className="text-sm text-muted-foreground">8 profils maximum.</span>}
            <Button onClick={() => goTo("questions")} disabled={config.profiles.length === 0}>Continuer vers les questions</Button>
          </div>
        </>
      )}

      <details className="rounded-xl border bg-card" open={ranges || wheel}>
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium hover:bg-muted/50">Mode de calcul {(ranges || wheel) && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent-soft-foreground">{wheel ? "Roue par domaines" : "Par plage de score"}</span>}</summary>
        <div className="space-y-3 border-t p-4">
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Mode de calcul">
            {([
              ["profiles", "Par profil (recommandé)", "Chaque réponse indique un profil. Le profil le plus souvent indiqué par le participant l'emporte."],
              ["ranges", "Par plage de score", "Chaque réponse rapporte des points. Le total, comparé à des plages que vous définissez, détermine le profil."],
              ["wheel", "Roue par domaines", "Le participant note des affirmations (curseur). Les notes, regroupées par domaine, dessinent sa roue : zones fortes, neutres, à renforcer."],
            ] as const).map(([id, title, text]) => (
              <label key={id} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", config.scoringMode === id ? "border-primary bg-primary/[0.04] ring-1 ring-primary" : "hover:bg-muted/50")}>
                <input type="radio" name="scoring-mode" className="sr-only" checked={config.scoringMode === id} onChange={() => update((c) => { c.scoringMode = id; if (id === "wheel") { c.wheel ??= { ...DEFAULT_WHEEL }; c.domains ??= []; } })} />
                <span><span className="block text-sm font-medium">{title}</span><span className="block text-sm text-muted-foreground">{text}</span></span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Vous pouvez changer de mode à tout moment : ce que vous avez saisi est conservé.</p>
        </div>
      </details>
    </div>
  );
}

const EXAMPLES: Array<{ quiz: string; profiles: string[] }> = [
  { quiz: "Coach financier : « Où en êtes-vous avec votre argent ? »", profiles: ["Gestionnaire serein", "Équilibriste", "En difficulté"] },
  { quiz: "Formateur : « Quel est votre niveau en anglais professionnel ? »", profiles: ["Autonome", "Intermédiaire", "Débutant motivé"] },
  { quiz: "Accompagnement de créateurs : « Êtes-vous prêt à lancer votre entreprise ? »", profiles: ["Prêt à décoller", "En préparation", "Au stade de l'idée"] },
  { quiz: "Coach de vie : « Quel est votre moteur principal ? »", profiles: ["Le Bâtisseur", "L'Explorateur", "Le Protecteur"] },
];

/** Comprendre la notion de profil avant d'en créer : le chemin réponses → profil → résultat, des conseils et des exemples. */
function ProfilesExplainer() {
  return (
    <div className="rounded-xl border bg-card">
      <ol className="grid gap-px overflow-hidden rounded-t-xl bg-border sm:grid-cols-3">
        {[
          ["1", "Vous créez 2 à 4 profils", "Les grands types de personnes que vous accompagnez."],
          ["2", "Chaque réponse désigne un profil", "À l'étape Questions, vous indiquez quel profil chaque réponse révèle."],
          ["3", "Le participant reçoit le sien", "Avec le diagnostic et le conseil que vous rédigez à l'étape Résultats."],
        ].map(([n, t, d]) => (
          <li key={n} className="flex gap-3 bg-card p-4">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>{n}</span>
            <span><span className="block text-sm font-medium">{t}</span><span className="mt-0.5 block text-xs text-muted-foreground">{d}</span></span>
          </li>
        ))}
      </ol>
      <details className="group border-t">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium hover:bg-muted/50">Conseils et exemples pour bien choisir vos profils</summary>
        <div className="space-y-4 px-4 pb-4 pt-1 text-sm">
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li><span className="text-foreground">Partez de vos offres</span> : chaque profil doit mener naturellement à l&apos;une d&apos;elles (ou à un niveau d&apos;accompagnement).</li>
            <li><span className="text-foreground">Des noms valorisants</span>, jamais blessants : « Débutant motivé » plutôt que « Nul en finances ».</li>
            <li><span className="text-foreground">Des profils bien distincts</span> : si deux profils recevraient le même conseil, fusionnez-les.</li>
            <li><span className="text-foreground">Classez-les</span> du plus avancé au moins avancé (ou du plus au moins prioritaire) : en cas d&apos;égalité, le premier l&apos;emporte.</li>
          </ul>
          <ul className="grid gap-2 sm:grid-cols-2">
            {EXAMPLES.map((e) => (
              <li key={e.quiz} className="rounded-lg bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">{e.quiz}</p>
                <p className="mt-1 font-medium">{e.profiles.join(" · ")}</p>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}
