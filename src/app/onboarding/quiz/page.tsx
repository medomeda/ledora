import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FirstQuiz } from "@/components/onboarding/first-quiz";
import { OnboardingSteps } from "@/components/onboarding/steps";
import { Brand } from "@/components/layout/brand";
import { exampleBrief } from "@/lib/quiz/example-brief";
import { getBusinessOf, requireUser } from "@/lib/auth/session";
import { getFeatures } from "@/lib/features";
import "@/server/bootstrap";

export const metadata: Metadata = { title: "Votre premier quiz" };

export default async function FirstQuizPage() {
  const user = await requireUser("/onboarding/quiz");
  const business = await getBusinessOf(user.id);
  if (!business) redirect("/dashboard");
  return (
    <div className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <Brand href="/dashboard" className="mb-8" />
        <OnboardingSteps current={2} />
        <h1 className="font-display text-3xl font-semibold">Votre premier quiz, en une minute</h1>
        <p className="mb-8 mt-2 max-w-xl text-muted-foreground">Un quiz attire vos prospects, les qualifie et les range dans votre CRM. Commençons par en créer un : vous le testerez juste après.</p>
        <div className="rounded-xl border bg-card p-6 sm:p-8">
          <FirstQuiz ai={getFeatures().ai} example={exampleBrief(business)} />
        </div>
        <p className="mt-6 text-center text-sm"><Link href="/dashboard" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">Passer, je découvrirai par moi-même</Link></p>
      </div>
    </div>
  );
}
