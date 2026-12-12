import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OnboardingSteps } from "@/components/onboarding/steps";
import { TestFirstQuiz } from "@/components/onboarding/test-first-quiz";
import { Brand } from "@/components/layout/brand";
import { requireUser } from "@/lib/auth/session";
import { ctxFor, requireBusiness } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { getPublicQuiz } from "@/services/quiz.service";

export const metadata: Metadata = { title: "Testez votre quiz" };
export const dynamic = "force-dynamic";

export default async function TestFirstQuizPage({ searchParams }: { searchParams: Promise<{ quiz?: string }> }) {
  const { quiz: quizId } = await searchParams;
  const user = await requireUser("/onboarding/test");
  const ctx = ctxFor(user.id);
  // Seulement un quiz PUBLIÉ de l'espace du coach connecté.
  const data = await read({ user: user.id }, (s) => {
    const business = requireBusiness(s, ctx);
    const quiz = s.quizzes.find((q) => q.id === quizId && q.businessId === business.id);
    return quiz ? getPublicQuiz(s, quiz.slug) : null;
  });
  if (!data) notFound();
  return (
    <div className="min-h-dvh bg-muted/40 px-4 py-8">
      <div className="mx-auto max-w-5xl">
        <Brand href="/dashboard" className="mb-6" />
        <OnboardingSteps current={3} />
        <h1 className="font-display text-3xl font-semibold">Votre quiz est en ligne. Testez-le !</h1>
        <p className="mb-6 mt-2 max-w-2xl text-muted-foreground">Passez-le comme le ferait un prospect. À la fin, regardez ce qui arrive dans votre CRM.</p>
        <TestFirstQuiz quizId={data.quizId} slug={data.slug} config={data.config} brand={{ name: data.brand.name, logoUrl: data.brand.logoUrl }} plan={data.plan} me={{ firstName: user.firstName, lastName: user.lastName, email: user.email }} />
      </div>
    </div>
  );
}
