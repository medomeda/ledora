import { cn } from "@/lib/utils/cn";

export interface WheelPoint { id: string; name: string; score: number; zone: "low" | "neutral" | "high" }

export const ZONE_LABELS = { low: "À renforcer", neutral: "Neutre", high: "Point fort" } as const;
const ZONE_CLASS = { low: "text-destructive", neutral: "text-muted-foreground", high: "text-success" } as const;
const ZONE_BAR = { low: "bg-destructive", neutral: "bg-muted-foreground/50", high: "bg-success" } as const;

/**
 * Roue par domaines : graphique radar (à partir de 3 domaines) et liste des domaines avec leur score et leur zone.
 * Composant sans état, utilisé sur la page de résultat du participant et dans la fiche prospect du CRM.
 */
export function WheelChart({ points, compact = false, className }: { points: WheelPoint[]; compact?: boolean; className?: string }) {
  return (
    <div className={cn("space-y-5", className)}>
      {points.length >= 3 && <Radar points={points} compact={compact} />}
      <ul className="space-y-2.5">
        {points.map((p) => (
          <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
            <span className="truncate font-medium">{p.name}</span>
            <span className="flex items-center gap-2 tabular-nums"><span className={cn("text-xs", ZONE_CLASS[p.zone])}>{ZONE_LABELS[p.zone]}</span><span className="w-10 text-right font-semibold">{p.score} %</span></span>
            <span className="col-span-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden><span className={cn("block h-full rounded-full", ZONE_BAR[p.zone])} style={{ width: `${Math.max(2, p.score)}%` }} /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Radar({ points, compact }: { points: WheelPoint[]; compact: boolean }) {
  const size = 320;
  const c = size / 2;
  const r = compact ? 92 : 104;
  const n = points.length;
  const at = (i: number, pct: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [c + Math.cos(a) * r * (pct / 100), c + Math.sin(a) * r * (pct / 100)] as const;
  };
  const poly = (pct: (i: number) => number) => points.map((_, i) => at(i, pct(i)).join(",")).join(" ");
  return (
    <svg viewBox={`-92 -6 ${size + 184} ${size + 12}`} role="img" aria-label={`Roue : ${points.map((p) => `${p.name} ${p.score} %`).join(", ")}`} className={cn("mx-auto block w-full", compact ? "max-w-sm" : "max-w-md")}>
      {[25, 50, 75, 100].map((ring) => <polygon key={ring} points={poly(() => ring)} fill="none" stroke="currentColor" className="text-border" strokeWidth={1} />)}
      {points.map((_, i) => { const [x, y] = at(i, 100); return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="currentColor" className="text-border" strokeWidth={1} />; })}
      <polygon points={poly((i) => Math.max(3, points[i]!.score))} fill="var(--primary)" fillOpacity={0.16} stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" />
      {points.map((p, i) => { const [x, y] = at(i, Math.max(3, p.score)); return <circle key={p.id} cx={x} cy={y} r={4.5} fill="currentColor" className={ZONE_CLASS[p.zone]} stroke="var(--card, #fff)" strokeWidth={1.5} />; })}
      {points.map((p, i) => {
        const [x, y] = at(i, 122);
        const anchor = Math.abs(x - c) < 8 ? "middle" : x > c ? "start" : "end";
        const label = p.name.length > 20 ? `${p.name.slice(0, 19)}…` : p.name;
        return <text key={p.id} x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className="fill-current text-[12px] font-medium">{label}</text>;
      })}
    </svg>
  );
}
