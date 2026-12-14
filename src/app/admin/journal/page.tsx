import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminFilters } from "@/components/admin/filters";
import { Pager } from "@/components/admin/pager";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireStaffUser } from "@/lib/auth/session";
import { AUDIT_ACTION_LABELS } from "@/lib/constants/labels";
import { fmtDateTime } from "@/lib/utils/dates";
import { ctxFor } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { listAudit } from "@/services/admin.service";
import { AUTH_EVENT_LABELS, AUTH_EVENT_TYPES, deviceLabel } from "@/lib/auth/events";
import { can } from "@/lib/permissions/staff";
import { listAuthEvents } from "@/server/auth-guard";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "Journal d'audit" };
type SP = Record<string, string | undefined>;
const TONE = { account: "info", quiz: "warning", plan: "ink", settings: "neutral", team: "success" } as const;

export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireStaffUser("/admin/journal");
  // Journal des connexions : adresses IP et appareils (données personnelles) → réservé aux administrateurs.
  const canSeeLogins = can(user.role, "settings.manage");
  if (sp.vue === "connexions" && canSeeLogins) return <LoginsLog sp={sp} />;
  const { page, existing } = await read("admin", (s) => ({ page: listAudit(s, ctxFor(user.id), { q: sp.q, action: sp.type, page: Number(sp.page) || 1 }), existing: new Set(s.businesses.map((b) => b.id)) }));
  return (
    <div>
      <PageHeader title="Journal d'audit" description="Qui a fait quoi, sur quoi et quand. Ce journal n'est pas modifiable." />
      {canSeeLogins && <JournalTabs current="actions" />}
      <AdminFilters placeholder="Rechercher une cible, un auteur ou un détail…" selects={[{ key: "type", label: "Toutes les actions", options: [{ value: "account", label: "Comptes" }, { value: "quiz", label: "Quiz" }, { value: "plan", label: "Offres" }, { value: "settings", label: "Réglages" }, { value: "team", label: "Équipe" }] }]} />
      <p className="mb-2 text-sm text-muted-foreground" aria-live="polite">{page.total} événement{page.total > 1 ? "s" : ""}</p>
      <Card className="overflow-hidden">
        {page.rows.length === 0 ? <EmptyState icon={ScrollText} title="Aucun événement" description="Les actions d'administration apparaîtront ici." /> : (
          <Table>
            <THead><tr><TH>Date</TH><TH>Action</TH><TH>Cible</TH><TH>Détail</TH><TH>Auteur</TH></tr></THead>
            <tbody>
              {page.rows.map((l) => (
                <TR key={l.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{fmtDateTime(l.createdAt)}</TD>
                  <TD><Badge tone={TONE[l.targetType]}>{AUDIT_ACTION_LABELS[l.action]}</Badge></TD>
                  <TD className="font-medium">{l.targetType === "account" && existing.has(l.targetId) ? <Link href={`/admin/comptes/${l.targetId}`} className="hover:underline">{l.targetLabel}</Link> : l.targetLabel}</TD>
                  <TD className="max-w-80 text-muted-foreground">{l.details || "—"}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{l.actorEmail}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pager basePath="/admin/journal" sp={sp} page={page.page} pages={page.pages} />
    </div>
  );
}

const EVENT_TONE: Record<string, "success" | "danger" | "warning" | "neutral" | "info"> = { login_success: "success", login_failure: "danger", login_blocked: "danger", reauth_failure: "danger", session_expired_idle: "neutral", session_expired_max: "neutral", logout: "neutral", reauth_success: "info", session_revoked: "warning" };

function JournalTabs({ current }: { current: "actions" | "connexions" }) {
  const tab = (active: boolean) => cn("border-b-2 px-4 py-3 text-sm font-medium", active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground");
  return (
    <nav aria-label="Journal" className="mb-6 flex gap-1 border-b">
      <Link href="/admin/journal" aria-current={current === "actions" ? "page" : undefined} className={tab(current === "actions")}>Actions d&apos;administration</Link>
      <Link href="/admin/journal?vue=connexions" aria-current={current === "connexions" ? "page" : undefined} className={tab(current === "connexions")}>Connexions</Link>
    </nav>
  );
}

/** Connexions réussies, refusées, bloquées, expirées… : pour repérer une tentative d'intrusion. */
async function LoginsLog({ sp }: { sp: SP }) {
  const page = Number(sp.page) || 1;
  const data = await listAuthEvents({ q: sp.q, type: AUTH_EVENT_TYPES.includes(sp.type as never) ? sp.type : undefined, page });
  const href = (p: number) => { const n = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); n.set("page", String(p)); return `/admin/journal?${n.toString()}`; };
  return (
    <div>
      <PageHeader title="Journal d'audit" description="Connexions à Leadora (clients et équipe) : réussites, refus, blocages et expirations de session." />
      <JournalTabs current="connexions" />
      <AdminFilters placeholder="Rechercher une adresse e-mail ou IP…" selects={[{ key: "type", label: "Tous les événements", options: AUTH_EVENT_TYPES.map((t) => ({ value: t, label: AUTH_EVENT_LABELS[t] })) }]} />
      <Card className="mt-4 overflow-hidden">
        {data.rows.length === 0 ? <EmptyState icon={ScrollText} title="Aucune connexion enregistrée" description="Les connexions apparaîtront ici dès la prochaine tentative." /> : (
          <Table>
            <THead><tr><TH>Date</TH><TH>Événement</TH><TH>Compte</TH><TH>Adresse IP</TH><TH>Appareil</TH></tr></THead>
            <tbody>
              {data.rows.map((e) => (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{fmtDateTime(e.createdAt)}</TD>
                  <TD><Badge tone={EVENT_TONE[e.type] ?? "neutral"}>{AUTH_EVENT_LABELS[e.type as keyof typeof AUTH_EVENT_LABELS] ?? e.type}</Badge>{e.detail && <span className="ml-2 text-xs text-muted-foreground">{e.detail}</span>}</TD>
                  <TD className="max-w-64 truncate">{e.email}</TD>
                  <TD className="whitespace-nowrap font-mono text-xs text-muted-foreground">{e.ip ?? "—"}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{deviceLabel(e.userAgent)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {(page > 1 || data.hasNext) && (
        <nav aria-label="Pagination" className="mt-4 flex justify-between text-sm">
          {page > 1 ? <Link href={href(page - 1)} className="font-medium hover:underline">← Plus récents</Link> : <span />}
          {data.hasNext && <Link href={href(page + 1)} className="font-medium hover:underline">Plus anciens →</Link>}
        </nav>
      )}
    </div>
  );
}
