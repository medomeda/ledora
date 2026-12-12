"use client";
import { CircleDot, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createFirstQuizAction } from "@/actions/onboarding";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils/cn";

/** Étape 2 du parcours d'accueil : un quiz prêt en une minute, à partir d'une phrase (IA) ou d'un modèle de roue de vie. */
export function FirstQuiz({ example, ai }: { example: string; ai: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ai" | "wheel">(ai ? "ai" : "wheel");
  const [brief, setBrief] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = () => start(async () => {
    setError(null);
    const r = await createFirstQuizAction({ mode, brief });
    if (!r.ok) return setError(r.fieldErrors?.brief ?? r.error);
    router.push(r.data.published ? `/onboarding/test?quiz=${r.data.quizId}` : `/lead-magnets/${r.data.quizId}`);
  });
  const choice = (id: "ai" | "wheel", Icon: typeof Sparkles, title: string, text: string) => (
    <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", mode === id ? "border-primary bg-card ring-1 ring-primary" : "bg-card/60 hover:border-primary/40")}>
      <input type="radio" name="first-mode" className="sr-only" checked={mode === id} onChange={() => setMode(id)} />
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span><span className="block font-medium">{title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{text}</span></span>
    </label>
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Comment créer votre premier quiz">
        {ai && choice("ai", Sparkles, "Je décris mon objectif", "Une phrase suffit : l'IA écrit les questions, les profils et les résultats.")}
        {choice("wheel", CircleDot, "Une roue de vie prête à l'emploi", "6 domaines (finances, santé, relations…) que vos prospects notent de 1 à 10.")}
      </div>
      {mode === "ai" && (
        <div className="space-y-1.5">
          <label htmlFor="first-brief" className="text-sm font-medium">Votre objectif en une phrase</label>
          <Textarea id="first-brief" rows={3} value={brief} maxLength={1000} placeholder={example} onChange={(e) => setBrief(e.target.value)} />
          <button type="button" onClick={() => setBrief(example.replace(/^Ex\. : /, ""))} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Partir de ce modèle</button>
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" loading={pending} disabled={mode === "ai" && brief.trim().length < 10} onClick={go}>{pending ? "Création de votre quiz…" : "Créer mon quiz"}</Button>
        <span className="text-sm text-muted-foreground">Il sera mis en ligne pour que vous puissiez le tester tout de suite. Vous pourrez tout modifier ensuite.</span>
      </div>
    </div>
  );
}
