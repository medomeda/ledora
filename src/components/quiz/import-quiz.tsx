"use client";
import { ArrowLeft, FileText } from "lucide-react";
import { useState, useTransition } from "react";
import { createQuizFromAiAction, importQuizAction } from "@/actions/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import type { QuizConfig } from "@/types/domain";

const EXAMPLE = `Quel type d'entrepreneur êtes-vous ?

1. Comment prenez-vous vos décisions ?
a) Vite, à l'instinct
b) Après avoir consulté mon entourage
c) Je repousse souvent

Profil A : Le Fonceur — Vous avancez vite et sans peur.
Profil B : Le Stratège — Vous réfléchissez avant d'agir.
Profil C : L'Hésitant — Vous avez besoin d'être rassuré.`;

/** Import d'un quiz existant : on colle le texte, on relit la proposition, on crée un brouillon (jamais publié). */
export function ImportQuiz() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ config: QuizConfig; warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [creating, startCreate] = useTransition();

  if (result) {
    const c = result.config;
    const wheel = c.scoringMode === "wheel";
    const domainName = (id?: string) => c.domains?.find((d) => d.id === id)?.name ?? "—";
    return (
      <div className="space-y-5">
        <button type="button" onClick={() => setResult(null)} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Modifier le texte</button>
        <div>
          <p className="flex flex-wrap items-center gap-2"><span className="font-display text-xl font-semibold">{c.title}</span><Badge tone="info">{wheel ? "Roue par domaines" : "Quiz à profils"}</Badge></p>
          <p className="mt-1 text-sm text-muted-foreground">{c.questions.length} {wheel ? "affirmation(s) à noter" : "question(s)"} · {wheel ? `${c.domains?.length ?? 0} domaine(s) · ` : ""}{c.profiles.length} profil(s)</p>
        </div>
        {result.warnings.length > 0 && <Alert tone="warning" title="À vérifier après la création"><ul className="list-disc space-y-1 pl-5">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Alert>}
        <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border p-4">
          {c.questions.map((q, i) => (
            <div key={q.id} className="text-sm">
              <p className="font-medium">{i + 1}. {q.title}{wheel && <span className="font-normal text-muted-foreground"> — {domainName(q.domainId)}{q.reversed ? " (inversée)" : ""}</span>}</p>
              {!wheel && <ul className="mt-1 space-y-0.5 pl-4 text-muted-foreground">{q.options.map((o) => <li key={o.id}>• {o.label}{o.profilePoints[0] ? <span className="text-xs"> → {c.profiles.find((p) => p.id === o.profilePoints[0]!.profileId)?.name}</span> : null}</li>)}</ul>}
            </div>
          ))}
          <div className="border-t pt-3 text-sm"><p className="font-medium">Profils</p><p className="text-muted-foreground">{c.profiles.map((p) => p.name).join(" · ")}</p></div>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button loading={creating} onClick={() => startCreate(async () => { const r = await createQuizFromAiAction({ config: c }); if (r && !r.ok) setError(r.error); })}>Créer le brouillon et le modifier</Button>
          <Button variant="outline" onClick={() => setResult(null)}>Recommencer</Button>
        </div>
        <p className="text-xs text-muted-foreground">Rien n&apos;est publié : vous relisez et complétez tout dans le créateur avant de publier.</p>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(null); start(async () => { const r = await importQuizAction({ text }); if (r.ok) setResult(r.data); else setError(r.fieldErrors?.text ?? r.error); }); }}>
      <Field label="Votre quiz existant" htmlFor="import-text" hint="Copiez-collez tout le texte : titre, questions, réponses et, si vous en avez, les profils de résultat.">
        <Textarea id="import-text" rows={12} value={text} maxLength={20_000} placeholder={EXAMPLE} onChange={(e) => setText(e.target.value)} className="font-mono text-sm" />
      </Field>
      <details className="rounded-lg border text-sm">
        <summary className="cursor-pointer select-none px-3 py-2 font-medium hover:bg-muted/50"><FileText className="mr-1.5 inline size-4" aria-hidden />Ce qui est reconnu</summary>
        <ul className="list-disc space-y-1 px-3 pb-3 pl-8 text-muted-foreground">
          <li>Des questions numérotées (« 1. », « Question 2 : ») ou qui se terminent par « ? ».</li>
          <li>Une réponse par ligne, précédée d&apos;un tiret, d&apos;une puce ou d&apos;une lettre (« a) », « B. »). Points facultatifs : « (3 pts) ».</li>
          <li>Des profils : « Profil A : Le Fonceur — description », « Majorité de B : … », « Résultat 1 : … ».</li>
          <li>Un questionnaire à noter (sans réponses), rangé par rubriques (« Finances : ») : il devient une roue par domaines.</li>
        </ul>
      </details>
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" loading={pending} disabled={text.trim().length < 20}>Analyser le texte</Button>
    </form>
  );
}
