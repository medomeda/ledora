"use client";
import { LogOut, Monitor, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { revokeMySessionAction, revokeOtherMySessionsAction } from "@/actions/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDateTime, fmtRelative } from "@/lib/utils/dates";

export interface DeviceRow { id: string; device: string; mobile: boolean; ip: string | null; createdAt: string; lastActivity: string; current: boolean }

/** Appareils connectés : où l'on est connecté, et déconnexion à distance (un appareil, ou tous les autres). */
export function SessionsList({ rows }: { rows: DeviceRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const others = rows.filter((r) => !r.current).length;
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-lg border">
        {rows.map((r) => {
          const Icon = r.mobile ? Smartphone : Monitor;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{r.device}{r.current && <Badge tone="success">Cet appareil</Badge>}</p>
                <p className="text-muted-foreground">{r.ip ? `IP ${r.ip} · ` : ""}connecté le {fmtDateTime(r.createdAt)} · actif {fmtRelative(r.lastActivity)}</p>
              </div>
              {!r.current && <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { const res = await revokeMySessionAction({ sessionId: r.id }); if (res.ok) { toast.success("Appareil déconnecté."); router.refresh(); } else toast.error(res.error); })}><LogOut /> Déconnecter</Button>}
            </li>
          );
        })}
      </ul>
      {others > 0 && <Button variant="outline" size="sm" loading={pending} onClick={() => start(async () => { const res = await revokeOtherMySessionsAction(); if (res.ok) { toast.success(`${res.data.count} appareil(s) déconnecté(s).`); router.refresh(); } else toast.error(res.error); })}>Déconnecter tous les autres appareils</Button>}
      <p className="text-xs text-muted-foreground">Un appareil que vous ne reconnaissez pas ? Déconnectez-le, puis changez votre mot de passe.</p>
    </div>
  );
}
