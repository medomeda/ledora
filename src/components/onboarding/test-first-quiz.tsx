"use client";
import { ArrowRight, PartyPopper, Share2, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { firstLeadAction } from "@/actions/onboarding";
import { QuizRunner, type Brand } from "@/components/quiz/quiz-runner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PlanId, QuizConfig } from "@/types/domain";

type Lead = { leadId: string; name: string; email: string; profileName: string | null; answers: number };

/**
 * Étape 3 du parcours d'accueil : le coach passe son propre quiz, en vrai, comme un prospect. À la fin, il voit son propre nom
 * arriver dans son CRM avec son profil : c'est le moment où il comprend ce que Leadora fera pour lui.
 */
export function TestFirstQuiz({ quizId, slug, config, brand, plan, me }: { quizId: string; slug: string; config: QuizConfig; brand: Brand; plan: PlanId; me: { firstName: string; lastName: string; email: string } }) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [checking, setChecking] = useState(false);
  const done = async () => {
    setChecking(true);
    const r = await firstLeadAction({ quizId });
    if (r.ok && r.data) setLead(r.data);
    setChecking(false);
  };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="overflow-hidden rounded-2xl border bg-background shadow-sm">
        <QuizRunner config={config} brand={brand} slug={slug} mode="public" plan={plan} prefill={me} onComplete={done} />
      </div>
      <aside className="space-y-4 lg:sticky lg:top-6">
        {lead ? (
          <div className="animate-pop-in space-y-4 rounded-2xl border-2 border-success bg-card p-5">
            <PartyPopper className="size-8 text-success" aria-hidden />
            <div>
              <p className="font-display text-xl font-semibold">Vous êtes votre premier prospect !</p>
              <p className="mt-1 text-sm text-muted-foreground">Voilà exactement ce qui se passera pour chaque personne qui répondra à votre quiz.</p>
            </div>
            <div className="rounded-xl bg-muted/60 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium"><Users className="size-4" aria-hidden />Nouveau dans votre CRM</p>
              <p className="mt-2 font-semibold">{lead.name}</p>
              <p className="break-all text-muted-foreground">{lead.email}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2">{lead.profileName && <Badge tone="info">{lead.profileName}</Badge>}<span className="text-muted-foreground">{lead.answers} réponses enregistrées</span></p>
            </div>
            <div className="flex flex-col gap-2">
              <Button asChild><Link href={`/crm/${lead.leadId}`}>Voir sa fiche dans le CRM <ArrowRight /></Link></Button>
              <Button asChild variant="outline"><Link href={`/lead-magnets/${quizId}`}><Share2 /> Personnaliser et partager mon quiz</Link></Button>
              <Button asChild variant="ghost"><Link href="/dashboard">Aller au tableau de bord</Link></Button>
            </div>
            <p className="text-xs text-muted-foreground">Votre propre participation peut être supprimée depuis la fiche (bouton Supprimer).</p>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border bg-card p-5">
            <p className="font-display text-lg font-semibold">Mettez-vous à la place de vos prospects</p>
            <ol className="space-y-2 text-sm text-muted-foreground">
              <li><span className="font-medium text-foreground">1.</span> Répondez aux questions de votre quiz, à gauche.</li>
              <li><span className="font-medium text-foreground">2.</span> Laissez vos coordonnées (déjà pré-remplies).</li>
              <li><span className="font-medium text-foreground">3.</span> Découvrez votre résultat… et ce qui arrive dans votre CRM.</li>
            </ol>
            {checking && <p className="text-sm text-muted-foreground">Vérification de votre CRM…</p>}
            <div className="flex flex-col gap-2 border-t pt-3">
              <Button asChild variant="outline" size="sm"><Link href={`/lead-magnets/${quizId}`}>Modifier mon quiz d&apos;abord</Link></Button>
              <Button asChild variant="ghost" size="sm"><Link href="/dashboard">Passer cette étape</Link></Button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
