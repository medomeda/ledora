"use client";
import { useState, useTransition } from "react";
import { createQuizAction } from "@/actions/quizzes";
import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { QUIZ_CATEGORIES } from "@/lib/constants/labels";

export function QuizCreateForm() {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"profiles" | "wheel">("profiles");
  const [error, setError] = useState<{ form?: string; title?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); setError(null); start(async () => { const r = await createQuizAction({ title, category, description, kind }); if (r && !r.ok) setError({ form: r.error, title: r.fieldErrors?.title }); }); }} className="space-y-5" noValidate>
      {error?.form && !error.title && <Alert tone="error">{error.form}</Alert>}
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium">Type de quiz</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {([
            ["profiles", "Quiz à profils", "Questions à choix de réponses : le participant découvre son profil (« Débutant motivé », « Expert »…)."],
            ["wheel", "Roue par domaines", "Le participant note des affirmations (curseur) : sa roue montre ses zones fortes, neutres et à renforcer."],
          ] as const).map(([id, t, d]) => (
            <label key={id} className={`flex cursor-pointer flex-col rounded-xl border p-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring ${kind === id ? "border-primary ring-1 ring-primary" : "hover:border-primary/40"}`}>
              <input type="radio" name="kind" className="sr-only" checked={kind === id} onChange={() => setKind(id)} />
              <span className="text-sm font-medium">{t}</span>
              <span className="mt-1 text-sm text-muted-foreground">{d}</span>
            </label>
          ))}
        </div>
        {kind === "wheel" && <p className="text-xs text-muted-foreground">Le quiz démarre avec 6 domaines et 12 affirmations d&apos;exemple que vous pourrez renommer, réécrire ou supprimer.</p>}
      </fieldset>
      <Field label="Titre du quiz" htmlFor="title" error={error?.title} hint="Formulez une question que votre cible se pose : « Quel est votre niveau de… ? »">
        <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={!!error?.title} placeholder="Ex. : Quel est votre niveau en … ? / Quel type de … êtes-vous ?" autoFocus />
      </Field>
      <Field label="Catégorie" htmlFor="category" optional>
        <Select id="category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choisir…</option>{QUIZ_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
      </Field>
      <Field label="Description courte" htmlFor="description" optional><Textarea id="description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Button type="submit" loading={pending}>Créer et commencer</Button>
    </form>
  );
}
