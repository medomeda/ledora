import { Flame, Snowflake, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TEMPERATURE_LABELS, type TemperatureResult } from "@/lib/crm/temperature";

const STYLE = { hot: { tone: "danger", Icon: Flame }, warm: { tone: "warning", Icon: Sun }, cold: { tone: "info", Icon: Snowflake } } as const;

/** Température d'un prospect, avec les raisons dans l'infobulle. Rien n'est affiché pour un prospect clos. */
export function TemperatureBadge({ t, className }: { t: TemperatureResult; className?: string }) {
  if (!t.level) return null;
  const { tone, Icon } = STYLE[t.level];
  return <Badge tone={tone} className={className} title={t.reasons.join(" · ")}><Icon className="size-3" aria-hidden />{TEMPERATURE_LABELS[t.level]}</Badge>;
}
