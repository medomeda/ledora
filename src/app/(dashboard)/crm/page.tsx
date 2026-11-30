import { BellRing, ChevronLeft, ChevronRight, Download, MessageCircle, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LeadFilters } from "@/components/crm/lead-filters";
import { CompleteFollowUpButton } from "@/components/crm/lead-panels";
import { LeadStatusBadge } from "@/components/crm/lead-status";
import { TemperatureBadge } from "@/components/crm/temperature-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { LEAD_STATUS_ORDER } from "@/lib/constants/labels";
import { buildMessage, whatsappLink } from "@/lib/crm/messages";
import { cn } from "@/lib/utils/cn";
import { fmtDate, fmtShortDate } from "@/lib/utils/dates";
import { ctxFor, requireBusiness } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { crmOverview, listLeads, listProfileNames, listTags, type LeadRow } from "@/services/lead.service";
import { listQuizzes } from "@/services/quiz.service";
import type { LeadStatus } from "@/types/domain";

export const metadata: Metadata = { title: "CRM" };
export const dynamic = "force-dynamic";
type SP = Record<string, string | undefined>;

export default async function CrmPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser("/crm");
  const ctx = ctxFor(user.id);
  const status = LEAD_STATUS_ORDER.includes(sp.status as LeadStatus) ? (sp.status as LeadStatus) : undefined;
  const filters = { q: sp.q, quizId: sp.quiz, profile: sp.profile, status, multiple: sp.multiple === "1", tagId: sp.tag, view: (["new", "followup", "hot"] as const).find((v) => v === sp.view), from: sp.from, to: sp.to, page: Number(sp.page) || 1 };
  const { page, quizzes, profiles, tags, totalLeads, overview, businessName } = await read({ user: user.id }, (s) => ({ page: listLeads(s, ctx, filters), quizzes: listQuizzes(s, ctx).map((q) => ({ id: q.id, title: q.title })), profiles: listProfileNames(s, ctx), tags: listTags(s, ctx), totalLeads: listLeads(s, ctx, { pageSize: 1 }).total, overview: crmOverview(s, ctx), businessName: requireBusiness(s, ctx).name }));
  const filtered = !!(sp.view || sp.q || sp.quiz || sp.profile || sp.status || sp.tag || sp.from || sp.to || sp.multiple);
  const pageHref = (p: number) => { const n = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); n.set("page", String(p)); return `/crm?${n.toString()}`; };
  const exportHref = `/crm/export?${new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]).toString()}`;

  return (
    <div>
      <PageHeader title="CRM" description="Les participants de vos quiz, devenus des contacts exploitables." actions={totalLeads > 0 ? <Button asChild variant="outline"><a href={exportHref}><Download /> Exporter en CSV</a></Button> : undefined} />
      {totalLeads === 0 ? (
        <Card><EmptyState icon={Users} title="Votre CRM est vide" description="Dès qu'un visiteur terminera l'un de vos quiz en laissant ses coordonnées, il apparaîtra ici avec ses réponses, son profil et son score." action={<Button asChild><Link href="/lead-magnets">Voir mes quiz</Link></Button>} /></Card>
      ) : (
        <>
          <ViewTabs current={sp.view} sp={sp} overview={overview} />
          {!sp.view && overview.due.length > 0 && <DueCard rows={overview.due} total={overview.dueCount} businessName={businessName} />}
          <LeadFilters quizzes={quizzes} profiles={profiles} tags={tags} />
          <p className="mb-2 mt-4 text-sm text-muted-foreground" aria-live="polite">{page.total} prospect{page.total > 1 ? "s" : ""}{filtered ? " correspondant aux filtres" : ""}</p>
          <Card className="overflow-hidden">
            {page.rows.length === 0 ? (
              <EmptyState icon={Users} title="Aucun prospect ne correspond" description="Modifiez ou réinitialisez les filtres pour élargir la recherche." />
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <THead><tr><TH>Prospect</TH><TH>Température</TH><TH>Profil</TH><TH className="text-right">Score</TH><TH>Quiz d&apos;origine</TH><TH>Inscrit le</TH><TH>Statut</TH></tr></THead>
                    <tbody>
                      {page.rows.map((l) => (
                        <TR key={l.id}>
                          <TD><Link href={`/crm/${l.id}`} className="font-medium hover:underline">{l.firstName} {l.lastName}</Link>{l.participations > 1 && <Badge tone="warning" className="ml-2" title="A participé plusieurs fois">{l.participations} quiz</Badge>}<p className="text-xs text-muted-foreground">{l.email}{l.phone ? ` · ${l.phone}` : ""}</p><FollowUpTag row={l} />{l.tags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{l.tags.slice(0, 3).map((t) => <span key={t.id} className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: `${t.color}1f`, color: t.color }}>{t.name}</span>)}</div>}</TD>
                          <TD><TemperatureBadge t={l.temperature} />{!l.temperature.level && <span className="text-muted-foreground">—</span>}</TD>
                          <TD>{l.profileName ? <Badge tone="info">{l.profileName}</Badge> : "—"}</TD>
                          <TD className="text-right tabular-nums">{l.score !== null ? `${l.score}/${l.maxScore}` : "—"}</TD>
                          <TD className="max-w-48 truncate text-muted-foreground">{l.originQuizTitle ?? "—"}</TD>
                          <TD className="whitespace-nowrap text-muted-foreground">{fmtDate(l.createdAt)}</TD>
                          <TD><LeadStatusBadge status={l.status} /></TD>
                        </TR>
                      ))}
                    </tbody>
                  </Table>
                </div>
                <ul className="divide-y md:hidden">
                  {page.rows.map((l) => (
                    <li key={l.id}><Link href={`/crm/${l.id}`} className="block p-4 hover:bg-muted/40">
                      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-medium">{l.firstName} {l.lastName}</p><p className="truncate text-xs text-muted-foreground">{l.email}</p></div><LeadStatusBadge status={l.status} /></div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><TemperatureBadge t={l.temperature} /><FollowUpTag row={l} />{l.profileName && <Badge tone="info">{l.profileName}</Badge>}{l.score !== null && <span>Score {l.score}/{l.maxScore}</span>}{l.participations > 1 && <Badge tone="warning">{l.participations} participations</Badge>}<span>{fmtDate(l.createdAt)}</span></div>
                    </Link></li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          {page.pages > 1 && (
            <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
              <Button asChild variant="outline" size="sm" className={page.page <= 1 ? "pointer-events-none opacity-50" : ""}><Link href={pageHref(page.page - 1)} aria-disabled={page.page <= 1}><ChevronLeft /> Précédent</Link></Button>
              <span className="text-sm text-muted-foreground">Page {page.page} sur {page.pages}</span>
              <Button asChild variant="outline" size="sm" className={page.page >= page.pages ? "pointer-events-none opacity-50" : ""}><Link href={pageHref(page.page + 1)} aria-disabled={page.page >= page.pages}>Suivant <ChevronRight /></Link></Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

/** Petite mention « À relancer » / « Relance le … » sous le nom du prospect. */
function FollowUpTag({ row }: { row: LeadRow }) {
  if (!row.followUpAt) return null;
  return <span className={cn("mt-1 inline-flex items-center gap-1 text-xs", row.followUpDue ? "font-medium text-accent-soft-foreground" : "text-muted-foreground")}><BellRing className="size-3" aria-hidden />{row.followUpDue ? "À relancer" : `Relance le ${fmtShortDate(row.followUpAt)}`}</span>;
}

/** Vues rapides : un clic pour voir qui contacter en priorité. */
function ViewTabs({ current, sp, overview }: { current?: string; sp: Record<string, string | undefined>; overview: { total: number; newCount: number; dueCount: number; hotCount: number } }) {
  const items = [
    { key: "", label: "Tous", n: overview.total },
    { key: "new", label: "Nouveaux", n: overview.newCount },
    { key: "followup", label: "À relancer", n: overview.dueCount, alert: overview.dueCount > 0 },
    { key: "hot", label: "Chauds", n: overview.hotCount },
  ];
  const href = (key: string) => { const n = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page" && k !== "view") as [string, string][]); if (key) n.set("view", key); const q = n.toString(); return q ? `/crm?${q}` : "/crm"; };
  return (
    <nav aria-label="Vues rapides" className="mb-4 flex gap-2 overflow-x-auto pb-1">
      {items.map((i) => {
        const active = (current ?? "") === i.key;
        return <Link key={i.key || "all"} href={href(i.key)} aria-current={active ? "page" : undefined} className={cn("flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary/40")}>{i.label}<span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-primary-foreground/20" : i.alert ? "bg-accent text-primary" : "bg-muted text-muted-foreground")}>{i.n}</span></Link>;
      })}
    </nav>
  );
}

/** Les prospects dont la relance est arrivée à échéance : contact direct ou « Fait » sans ouvrir la fiche. */
function DueCard({ rows, total, businessName }: { rows: LeadRow[]; total: number; businessName: string }) {
  return (
    <Card className="mb-4 border-accent">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold"><BellRing className="size-4 text-accent-soft-foreground" aria-hidden />À relancer aujourd&apos;hui <Badge tone="warning">{total}</Badge></h2>
        {total > rows.length && <Link href="/crm?view=followup" className="text-sm font-medium hover:underline">Tout voir</Link>}
      </div>
      <ul className="divide-y">
        {rows.map((l) => {
          const wa = l.phone ? whatsappLink(l.phone, buildMessage("followup", { firstName: l.firstName, quizTitle: l.originQuizTitle, profileName: l.profileName, businessName, bookingUrl: null }).body) : null;
          return (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <Link href={`/crm/${l.id}`} className="font-medium hover:underline">{l.firstName} {l.lastName}</Link>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><span>Relance du {fmtShortDate(l.followUpAt!)}</span>{l.profileName && <span>· {l.profileName}</span>}<TemperatureBadge t={l.temperature} /></p>
              </div>
              <div className="flex items-center gap-2">
                {wa && <Button asChild size="sm" variant="outline"><a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Écrire à ${l.firstName} sur WhatsApp`}><MessageCircle /> WhatsApp</a></Button>}
                <CompleteFollowUpButton leadId={l.id} />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
