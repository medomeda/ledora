import { ArrowLeft, Calendar, Check, FileText, Mail, Phone, Sparkles, UserPlus, X, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FollowUpPanel, LeadActions, NotesPanel, QuickContact, StatusSelect, TagsPanel } from "@/components/crm/lead-panels";
import { TemperatureBadge } from "@/components/crm/temperature-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { guard } from "@/lib/auth/guard";
import { requireUser } from "@/lib/auth/session";
import { SOURCE_LABELS } from "@/lib/constants/labels";
import { buildMessage, type MessageKind } from "@/lib/crm/messages";
import { formatLong } from "@/lib/booking/time";
import { siteUrl } from "@/lib/site";
import { fmtDate, fmtDateTime, fmtRelative } from "@/lib/utils/dates";
import { initials } from "@/lib/utils/text";
import { ctxFor } from "@/server/context";
import "@/server/bootstrap";
import { read } from "@/server/db/store";
import { getLead, type ParticipationView, type TimelineEvent } from "@/services/lead.service";
import type { TrafficSource } from "@/types/domain";

export const metadata: Metadata = { title: "Fiche prospect" };
export const dynamic = "force-dynamic";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/crm/${id}`);
  const detail = await guard(() => read({ user: user.id }, (s) => getLead(s, ctxFor(user.id), id)));
  const { lead, tags, notes, participations, temperature, followUpDue, timeline, appointments, timezone } = detail;
  const name = `${lead.firstName} ${lead.lastName}`.trim();
  const ctxMsg = { firstName: lead.firstName, quizTitle: detail.lastQuizTitle, profileName: detail.lastProfileName, businessName: detail.businessName, bookingUrl: detail.bookingPath ? `${siteUrl()}${detail.bookingPath}` : null };
  const messages = Object.fromEntries((["first", "followup", "appointment"] as MessageKind[]).map((k) => [k, buildMessage(k, ctxMsg)])) as Record<MessageKind, { subject: string; body: string }>;
  const closed = lead.status === "converted" || lead.status === "not_interested";

  return (
    <div>
      <Link href="/crm" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> CRM</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent text-lg font-semibold text-primary">{initials(lead.firstName, lead.lastName)}</span>
          <div>
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-2xl font-semibold sm:text-3xl">{name}<TemperatureBadge t={temperature} className="text-sm" /></h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <a href={`mailto:${lead.email}`} className="flex items-center gap-1.5 hover:text-foreground"><Mail className="size-4" />{lead.email}</a>
              {lead.phone && <a href={`tel:${lead.phone.replace(/\s/g, "")}`} className="flex items-center gap-1.5 hover:text-foreground"><Phone className="size-4" />{lead.phone}</a>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2"><StatusSelect leadId={lead.id} status={lead.status} /><LeadActions leadId={lead.id} firstName={lead.firstName} lastName={lead.lastName} phone={lead.phone} email={lead.email} /></div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section aria-labelledby="chrono">
            <h2 id="chrono" className="mb-3 font-display text-lg font-semibold">Chronologie</h2>
            <Card><Timeline events={timeline} timezone={timezone} /></Card>
          </section>
          <section aria-labelledby="hist">
            <h2 id="hist" className="mb-1 font-display text-lg font-semibold">Participations ({participations.length})</h2>
            {new Set(participations.map((p) => p.quizId)).size > 1 && <p className="mb-3 text-sm text-muted-foreground">Ce prospect a participé à {new Set(participations.map((p) => p.quizId)).size} quiz différents.</p>}
            {new Set(participations.map((p) => p.quizId)).size <= 1 && <div className="mb-3" />}
            <div className="space-y-4">
              {participations.map((p) => <ParticipationCard key={p.submissionId} p={p} />)}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <Card className={followUpDue ? "border-accent" : undefined}><CardHeader><CardTitle>Relance</CardTitle></CardHeader><CardBody><FollowUpPanel leadId={lead.id} followUpAt={lead.followUpAt} due={followUpDue} closed={closed} /></CardBody></Card>
          <Card><CardHeader><CardTitle>Contacter</CardTitle></CardHeader><CardBody><QuickContact email={lead.email} phone={lead.phone} messages={messages} /></CardBody></Card>
          {appointments.length > 0 && <Card><CardHeader><CardTitle>Rendez-vous</CardTitle></CardHeader><ul className="divide-y">{appointments.map((a) => <li key={a.id} className="px-5 py-3 text-sm"><p className="flex items-center justify-between gap-2 font-medium"><span>{a.typeName}</span>{a.status === "cancelled" ? <Badge tone="danger">Annulé</Badge> : a.status === "completed" ? <Badge tone="success">Tenu</Badge> : a.status === "no_show" ? <Badge tone="neutral">Absent</Badge> : <Badge tone="info">Confirmé</Badge>}</p><p className="text-muted-foreground">{formatLong(a.startsAt, timezone)}</p>{a.guestNote && <p className="mt-1 text-muted-foreground">« {a.guestNote} »</p>}</li>)}</ul></Card>}
          <Card>
            <CardHeader><CardTitle>Suivi commercial</CardTitle></CardHeader>
            <CardBody className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Inscrit le</span><span>{fmtDate(lead.createdAt)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Dernière interaction</span><span>{lead.lastInteractionAt ? fmtRelative(lead.lastInteractionAt) : "—"}</span></div>
            </CardBody>
          </Card>
          <Card><CardHeader><CardTitle>Tags</CardTitle></CardHeader><CardBody><TagsPanel leadId={lead.id} tags={tags} /></CardBody></Card>
          <Card><CardHeader><CardTitle>Notes</CardTitle></CardHeader><CardBody><NotesPanel leadId={lead.id} notes={notes} /></CardBody></Card>
        </aside>
      </div>
    </div>
  );
}

function ParticipationCard({ p }: { p: ParticipationView }) {
  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <Link href={`/lead-magnets/${p.quizId}/stats`} className="font-medium hover:underline">{p.quizTitle}</Link>
          {p.objective && <p className="mt-0.5 text-sm text-muted-foreground">Objectif : {p.objective}</p>}
          <p className="mt-0.5 text-xs text-muted-foreground">{p.completedAt ? fmtDateTime(p.completedAt) : `Commencé le ${fmtDateTime(p.startedAt)} — non terminé`}{p.versionNumber ? ` · version ${p.versionNumber} du quiz` : ""}</p>
        </div>
        {p.status === "completed" ? <div className="text-right"><p className="font-display text-xl font-semibold tabular-nums">{p.totalScore}<span className="text-sm text-muted-foreground">/{p.maxScore}</span></p>{p.profileName && <Badge tone="info">{p.profileName}</Badge>}</div> : <Badge>Incomplète</Badge>}
      </CardHeader>
      <CardBody className="space-y-4">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Source</dt><dd>{SOURCE_LABELS[p.source as TrafficSource] ?? p.source}</dd></div>
          <div><dt className="text-xs text-muted-foreground">UTM</dt><dd className="truncate">{[p.utmSource, p.utmMedium, p.utmCampaign].filter(Boolean).join(" / ") || "—"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Consentement marketing</dt><dd className="flex items-center gap-1.5">{p.marketingConsent ? <><Check className="size-4 text-success" /> Oui, le {p.consentedAt ? fmtDate(p.consentedAt) : "—"}</> : <><X className="size-4 text-muted-foreground" /> Non</>}</dd></div>
        </dl>
        {p.marketingConsent && <p className="text-xs text-muted-foreground">Politique de confidentialité acceptée : version {p.consentPolicyVersion}.</p>}
        {p.answers.length > 0 && (
          <details className="group rounded-lg border">
            <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-medium hover:bg-muted/50">Voir les {p.answers.length} réponses</summary>
            <ol className="divide-y border-t">
              {p.answers.map((a, i) => <li key={i} className="flex items-start justify-between gap-4 px-3 py-2.5 text-sm"><div><p className="text-muted-foreground">{i + 1}. {a.question}</p><p className="font-medium">{a.choices.join(" · ")}</p></div><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{a.score} pt</span></li>)}
            </ol>
          </details>
        )}
      </CardBody>
    </Card>
  );
}

const TIMELINE_ICON: Record<TimelineEvent["kind"], typeof Sparkles> = { created: UserPlus, quiz: Sparkles, note: FileText, appointment: Calendar, cancelled: XCircle };

/** Tout ce qui est arrivé à ce prospect, du plus récent au plus ancien. */
function Timeline({ events, timezone }: { events: TimelineEvent[]; timezone: string }) {
  return (
    <ol className="divide-y">
      {events.map((e) => {
        const Icon = TIMELINE_ICON[e.kind];
        return (
          <li key={e.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{e.title}</p>
              {(e.detail || e.when) && <p className="break-words text-sm text-muted-foreground">{[e.detail, e.when ? formatLong(e.when, timezone) : null].filter(Boolean).join(" · ")}</p>}
            </div>
            <time dateTime={e.at} className="shrink-0 whitespace-nowrap text-xs text-muted-foreground" title={fmtDateTime(e.at)}>{fmtRelative(e.at)}</time>
          </li>
        );
      })}
    </ol>
  );
}
