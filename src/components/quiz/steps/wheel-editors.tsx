"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { ImproveButton } from "@/components/quiz/improve-button";
import type { StepProps } from "@/components/quiz/quiz-builder";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { Input, Select, Switch } from "@/components/ui/input";
import { PROFILE_COLORS } from "@/lib/constants/profile-colors";
import { blankDomain, blankScaleQuestion } from "@/lib/quiz/factory";
import { cn } from "@/lib/utils/cn";
import { wheelOf } from "@/services/scoring.service";
import type { QuizConfig, WheelConfig } from "@/types/domain";

/** Domaines proposés en un clic : les plus courants d'une « roue de vie ». */
const SUGGESTIONS = ["Vie professionnelle", "Finances", "Santé et énergie", "Relations", "Famille", "Couple", "Développement personnel", "Loisirs", "Environnement", "Spiritualité"];

export const domainColor = (index: number) => PROFILE_COLORS[index % PROFILE_COLORS.length]!;

type Update = StepProps["update"];

function move<T>(arr: T[], from: number, to: number) {
  if (to < 0 || to >= arr.length) return;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item!);
}

/** Étape Profils, mode roue : les domaines mesurés et les réglages de l'échelle. */
export function WheelDomainsEditor({ config, update }: { config: QuizConfig; update: Update }) {
  const domains = config.domains ?? [];
  const w = wheelOf(config);
  const setWheel = (patch: Partial<WheelConfig>) => update((c) => void (c.wheel = { ...wheelOf(c), ...patch }));
  const add = (name = "") => update((c) => void (c.domains = [...(c.domains ?? []), blankDomain(name)]));
  const remove = (i: number) => update((c) => {
    const id = c.domains![i]!.id;
    c.domains!.splice(i, 1);
    c.questions.forEach((q) => { if (q.domainId === id) delete q.domainId; });
    c.profiles.forEach((p) => { if (p.domainId === id) delete p.domainId; });
  });
  const unused = SUGGESTIONS.filter((s) => !domains.some((d) => d.name.trim().toLowerCase() === s.toLowerCase()));
  const scale = `${w.min}-${w.max}`;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-semibold">Les domaines de la roue</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Chaque domaine est une « part » de la roue (finances, santé, relations…). Les notes du participant sont regroupées par domaine : sa roue montre ses zones fortes, neutres et à renforcer. Comptez 4 à 8 domaines.</p>
      </div>

      {domains.length === 0 ? (
        <Card><EmptyState icon={Plus} title="Aucun domaine pour l'instant" description="Ajoutez vos domaines, ou choisissez-en parmi les suggestions ci-dessous." /></Card>
      ) : (
        <ol className="space-y-2">
          {domains.map((d, i) => (
            <li key={d.id} className="flex items-center gap-3 rounded-xl border bg-card p-2.5 sm:p-3">
              <span className="size-3.5 shrink-0 rounded-full" style={{ background: domainColor(i) }} aria-hidden />
              <Input aria-label={`Nom du domaine ${i + 1}`} value={d.name} maxLength={60} placeholder="Nom du domaine, par exemple « Finances »" onChange={(e) => update((c) => void (c.domains![i]!.name = e.target.value))} className="h-9" />
              <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{config.questions.filter((q) => q.domainId === d.id).length} question(s)</span>
              <div className="flex shrink-0">
                <Button variant="ghost" size="icon-sm" aria-label={`Monter le domaine ${d.name || i + 1}`} disabled={i === 0} onClick={() => update((c) => move(c.domains!, i, i - 1))}><ArrowUp /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Descendre le domaine ${d.name || i + 1}`} disabled={i === domains.length - 1} onClick={() => update((c) => move(c.domains!, i, i + 1))}><ArrowDown /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Supprimer le domaine ${d.name || i + 1}`} onClick={() => remove(i)}><Trash2 /></Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {domains.length < 12 && <Button variant="outline" size="sm" onClick={() => add()}><Plus /> Ajouter un domaine</Button>}
        {domains.length < 12 && unused.slice(0, 6).map((s) => <button key={s} type="button" onClick={() => add(s)} className="rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground">+ {s}</button>)}
      </div>

      <details className="rounded-xl border bg-card" open>
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium hover:bg-muted/50">Échelle et calcul du résultat</summary>
        <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
          <Field label="Échelle des notes" htmlFor="w-scale">
            <Select id="w-scale" value={scale} onChange={(e) => { const [min, max] = e.target.value.split("-").map(Number); setWheel({ min, max }); }}>
              <option value="1-5">De 1 à 5 (boutons)</option>
              <option value="1-10">De 1 à 10 (curseur)</option>
              <option value="0-10">De 0 à 10 (curseur)</option>
              {!["1-5", "1-10", "0-10"].includes(scale) && <option value={scale}>De {w.min} à {w.max}</option>}
            </Select>
          </Field>
          <Field label="Profil attribué" htmlFor="w-pick" hint={w.pick === "weakest" ? "Idéal pour proposer un accompagnement là où le besoin est le plus fort." : "Idéal pour révéler un talent ou un moteur dominant."}>
            <Select id="w-pick" value={w.pick} onChange={(e) => setWheel({ pick: e.target.value as WheelConfig["pick"] })}>
              <option value="weakest">Celui du domaine le plus faible</option>
              <option value="strongest">Celui du domaine le plus fort</option>
            </Select>
          </Field>
          <Field label="Libellé de la note minimale" htmlFor="w-minl"><Input id="w-minl" value={w.minLabel} maxLength={40} onChange={(e) => setWheel({ minLabel: e.target.value })} /></Field>
          <Field label="Libellé de la note maximale" htmlFor="w-maxl"><Input id="w-maxl" value={w.maxLabel} maxLength={40} onChange={(e) => setWheel({ maxLabel: e.target.value })} /></Field>
          <Field label="Zone à renforcer : moins de" htmlFor="w-low" hint="En pourcentage du score maximal du domaine."><div className="flex items-center gap-2"><Input id="w-low" type="number" min={0} max={100} value={w.lowThreshold} onChange={(e) => setWheel({ lowThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="w-24" /><span className="text-sm text-muted-foreground">%</span></div></Field>
          <Field label="Point fort : à partir de" htmlFor="w-high" hint="Entre les deux : zone neutre."><div className="flex items-center gap-2"><Input id="w-high" type="number" min={0} max={100} value={w.highThreshold} onChange={(e) => setWheel({ highThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="w-24" /><span className="text-sm text-muted-foreground">%</span></div></Field>
        </div>
      </details>
    </div>
  );
}

/** Étape Questions, mode roue : des affirmations notées sur l'échelle, chacune rattachée à un domaine. */
export function WheelQuestions({ config, update, goTo }: { config: QuizConfig; update: Update; goTo: StepProps["goTo"] }) {
  const domains = config.domains ?? [];
  const w = wheelOf(config);
  const count = (id: string) => config.questions.filter((q) => q.domainId === id).length;
  const add = () => {
    // La nouvelle question va au domaine qui en a le moins : la roue reste équilibrée.
    const target = [...domains].sort((a, b) => count(a.id) - count(b.id))[0];
    update((c) => void c.questions.push(blankScaleQuestion("", target?.id)));
  };

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">Écrivez des affirmations que le participant note de <strong className="font-medium text-foreground">{w.min}</strong> ({w.minLabel.toLowerCase()}) à <strong className="font-medium text-foreground">{w.max}</strong> ({w.maxLabel.toLowerCase()}), par exemple « Je suis serein avec mon budget ». Chacune mesure un domaine ; 2 ou 3 par domaine suffisent.</p>
      {domains.length === 0 && <Alert tone="warning">Aucun domaine n&apos;est défini. <button className="font-medium underline" onClick={() => goTo("profiles")}>Définissez-les à l&apos;étape Profils</button> pour y rattacher vos affirmations.</Alert>}
      {domains.length > 0 && (
        <div className="flex flex-wrap gap-2 rounded-xl border bg-card p-3" aria-label="Questions par domaine">
          {domains.map((d, i) => <span key={d.id} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs", count(d.id) === 0 ? "bg-destructive-soft text-destructive-soft-foreground" : "bg-muted")}><span className="size-2 rounded-full" style={{ background: domainColor(i) }} aria-hidden />{d.name || "Sans nom"} : {count(d.id)}</span>)}
        </div>
      )}

      <ol className="space-y-3">
        {config.questions.map((q, qi) => (
          <li key={q.id}>
            <Card className="space-y-3 p-3 sm:p-4">
              {q.type !== "scale" ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 text-sm"><span className="font-medium">{qi + 1}. {q.title || "Question sans intitulé"}</span><span className="block text-muted-foreground">Cette question propose des choix de réponses : la roue utilise des notes.</span></p>
                  <Button size="sm" variant="outline" onClick={() => update((c) => { const x = c.questions[qi]!; x.type = "scale"; x.domainId ??= domains[0]?.id; })}>Transformer en note</Button>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <span className="mt-1.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold">{qi + 1}</span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input aria-label={`Affirmation ${qi + 1}`} className="pr-10" value={q.title} maxLength={300} placeholder="Ex. : Je me sens en forme au quotidien" onChange={(e) => update((c) => void (c.questions[qi]!.title = e.target.value))} />
                      <ImproveButton kind="question" value={q.title} onApply={(v) => update((c) => void (c.questions[qi]!.title = v.slice(0, 300)))} />
                    </div>
                    <div className="flex shrink-0">
                      <Button variant="ghost" size="icon-sm" aria-label={`Monter l'affirmation ${qi + 1}`} disabled={qi === 0} onClick={() => update((c) => move(c.questions, qi, qi - 1))}><ArrowUp /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Descendre l'affirmation ${qi + 1}`} disabled={qi === config.questions.length - 1} onClick={() => update((c) => move(c.questions, qi, qi + 1))}><ArrowDown /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Supprimer l'affirmation ${qi + 1}`} onClick={() => update((c) => void c.questions.splice(qi, 1))}><Trash2 /></Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pl-10">
                    <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Domaine</span>
                      <Select aria-label={`Domaine de l'affirmation ${qi + 1}`} value={q.domainId ?? ""} onChange={(e) => update((c) => { const x = c.questions[qi]!; if (e.target.value) x.domainId = e.target.value; else delete x.domainId; })} className={cn("h-9 w-56", !q.domainId && "border-destructive")}>
                        <option value="">Choisir un domaine…</option>
                        {domains.map((d) => <option key={d.id} value={d.id}>{d.name || "Domaine sans nom"}</option>)}
                      </Select>
                    </label>
                    <label className="flex items-center gap-2 text-sm" title="Pour une affirmation négative (« Je m'inquiète pour mes fins de mois ») : une note haute signale une difficulté, elle est donc inversée dans le calcul."><Switch checked={!!q.reversed} onChange={(e) => update((c) => { const x = c.questions[qi]!; if (e.target.checked) x.reversed = true; else delete x.reversed; })} /> Affirmation négative (note inversée)</label>
                  </div>
                </>
              )}
            </Card>
          </li>
        ))}
      </ol>
      {config.questions.length < 30 && <Button onClick={add} variant="outline" className="w-full border-dashed"><Plus /> Ajouter une affirmation</Button>}
    </div>
  );
}
