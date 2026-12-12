import { Check } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const STEPS = ["Votre activité", "Votre premier quiz", "Testez-le"];

/** Repère du parcours d'accueil : où en est le coach, et ce qui l'attend. */
export function OnboardingSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="mb-8 flex items-center gap-2 text-sm" aria-label="Étapes de démarrage">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={n === current ? "step" : undefined}>
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-success text-white" : n === current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{done ? <Check className="size-3.5" /> : n}</span>
            <span className={cn("hidden sm:inline", n === current ? "font-medium" : "text-muted-foreground")}>{label}</span>
            {n < STEPS.length && <span className="mx-1 h-px w-6 bg-border sm:w-10" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
