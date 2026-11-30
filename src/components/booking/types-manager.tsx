"use client";
import { Check, Clock, Copy, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createAppointmentTypeAction, deleteAppointmentTypeAction, updateAppointmentTypeAction } from "@/actions/appointments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { Input, Select, Switch, Textarea } from "@/components/ui/input";
import { DURATIONS } from "@/lib/booking/slots";
import { LOCATION_LABELS_PUBLIC } from "@/lib/booking/labels";
import type { AppointmentLocation, AppointmentType } from "@/types/domain";
import { CalendarPlus } from "lucide-react";

interface Draft { name: string; description: string; durationMin: number; location: AppointmentLocation; locationDetail: string; active: boolean }
const EMPTY: Draft = { name: "", description: "", durationMin: 30, location: "video", locationDetail: "", active: true };
const DETAIL: Record<AppointmentLocation, { label: string; placeholder: string; required: boolean }> = {
  video: { label: "Lien de visioconférence", placeholder: "https://meet.google.com/…", required: true },
  in_person: { label: "Adresse", placeholder: "12 rue des Lilas, Abidjan", required: true },
  phone: { label: "Précision (facultatif)", placeholder: "Je vous appelle au numéro indiqué.", required: false },
  whatsapp: { label: "Précision (facultatif)", placeholder: "Appel WhatsApp au numéro indiqué.", required: false },
};

/** Types de rendez-vous : liste, création, modification, activation et lien de réservation à partager. */
export function TypesManager({ types, origin, businessSlug }: { types: AppointmentType[]; origin: string; businessSlug: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<AppointmentType | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const open = (t?: AppointmentType) => { setErrors({}); setDraft(t ? { name: t.name, description: t.description, durationMin: t.durationMin, location: t.location, locationDetail: t.locationDetail, active: t.active } : EMPTY); setEditing({ id: t?.id ?? null }); };
  const save = () => start(async () => {
    const payload = { ...draft, name: draft.name.trim() };
    const r = editing?.id ? await updateAppointmentTypeAction({ typeId: editing.id, ...payload }) : await createAppointmentTypeAction(payload);
    if (r.ok) { toast.success(editing?.id ? "Type de rendez-vous mis à jour." : "Type de rendez-vous créé."); setEditing(null); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); if (!r.fieldErrors) toast.error(r.error); }
  });
  const toggle = (t: AppointmentType) => start(async () => { const r = await updateAppointmentTypeAction({ typeId: t.id, name: t.name, description: t.description, durationMin: t.durationMin, location: t.location, locationDetail: t.locationDetail, active: !t.active }); if (r.ok) router.refresh(); else toast.error(r.error); });
  const remove = () => start(async () => { const r = await deleteAppointmentTypeAction({ typeId: toDelete!.id }); if (r.ok) { toast.success("Type supprimé."); setToDelete(null); router.refresh(); } else { toast.error(r.error); setToDelete(null); } });
  const link = (t: AppointmentType) => `${origin}/rdv/${businessSlug}/${t.slug}`;
  const copy = async (url: string, key: string) => { try { await navigator.clipboard.writeText(url); setCopied(key); setTimeout(() => setCopied(null), 1800); } catch { toast.error("Copie impossible. Sélectionnez le lien manuellement."); } };
  const detail = DETAIL[draft.location];

  return (
    <div className="space-y-4">
      {types.length > 0 && (
        <Card className="p-4 sm:p-5">
          <p className="text-sm font-medium">Votre page de réservation</p>
          <p className="mt-0.5 text-sm text-muted-foreground">Un seul lien qui présente tous vos rendez-vous actifs. Chaque type a aussi son propre lien direct ci-dessous.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 text-sm">{`${origin}/rdv/${businessSlug}`}</code>
            <Button variant="outline" size="sm" onClick={() => copy(`${origin}/rdv/${businessSlug}`, "all")}>{copied === "all" ? <Check /> : <Copy />} {copied === "all" ? "Copié" : "Copier"}</Button>
            <Button asChild variant="outline" size="sm"><a href={`/rdv/${businessSlug}`} target="_blank" rel="noopener noreferrer"><ExternalLink /> Voir</a></Button>
          </div>
        </Card>
      )}

      {types.length === 0 ? (
        <Card><EmptyState icon={CalendarPlus} title="Créez votre premier type de rendez-vous" description="Par exemple « Diagnostic offert, 30 minutes ». Vos prospects choisiront un créneau libre selon vos disponibilités." action={<Button onClick={() => open()}><Plus /> Nouveau type de rendez-vous</Button>} /></Card>
      ) : (
        <ul className="space-y-3">
          {types.map((t) => (
            <li key={t.id}>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-display text-base font-semibold">{t.name}{!t.active && <Badge tone="neutral">Désactivé</Badge>}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"><span className="flex items-center gap-1"><Clock className="size-3.5" />{t.durationMin} min</span><span>{LOCATION_LABELS_PUBLIC[t.location]}</span></p>
                    {t.description && <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>}
                  </div>
                  <label className="flex items-center gap-2 text-sm"><Switch checked={t.active} disabled={pending} onChange={() => toggle(t)} aria-label={`Proposer « ${t.name} » au public`} />{t.active ? "Actif" : "Inactif"}</label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-1.5 text-xs">{link(t)}</code>
                  <Button variant="outline" size="sm" onClick={() => copy(link(t), t.id)}>{copied === t.id ? <Check /> : <Copy />} {copied === t.id ? "Copié" : "Copier"}</Button>
                  <Button variant="outline" size="sm" onClick={() => open(t)}><Pencil /> Modifier</Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Supprimer « ${t.name} »`} onClick={() => setToDelete(t)}><Trash2 className="size-4" /></Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {types.length > 0 && types.length < 10 && <Button variant="outline" onClick={() => open()}><Plus /> Nouveau type de rendez-vous</Button>}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing?.id ? "Modifier le type de rendez-vous" : "Nouveau type de rendez-vous"} description="Ce que vos prospects voient avant de réserver.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            <Field label="Nom" htmlFor="at-name" error={errors.name}><Input id="at-name" value={draft.name} maxLength={80} placeholder="Diagnostic offert" onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label="Description" htmlFor="at-desc" optional error={errors.description}><Textarea id="at-desc" rows={2} maxLength={500} placeholder="30 minutes pour faire le point sur votre situation." value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Durée" htmlFor="at-dur"><Select id="at-dur" value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Number(e.target.value) })}>{DURATIONS.map((d) => <option key={d} value={d}>{d} minutes</option>)}</Select></Field>
              <Field label="Lieu" htmlFor="at-loc"><Select id="at-loc" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value as AppointmentLocation })}>{(Object.keys(LOCATION_LABELS_PUBLIC) as AppointmentLocation[]).map((l) => <option key={l} value={l}>{LOCATION_LABELS_PUBLIC[l]}</option>)}</Select></Field>
            </div>
            <Field label={detail.label} htmlFor="at-detail" optional={!detail.required} error={errors.locationDetail} hint="Communiqué au prospect uniquement après sa réservation."><Input id="at-detail" value={draft.locationDetail} maxLength={300} placeholder={detail.placeholder} onChange={(e) => setDraft({ ...draft, locationDetail: e.target.value })} /></Field>
            <label className="flex items-center gap-3 text-sm"><Switch checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Proposé au public</label>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setEditing(null)}>Annuler</Button><Button type="submit" loading={pending}>{editing?.id ? "Enregistrer" : "Créer"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)} title="Supprimer ce type de rendez-vous ?" description="Son lien cessera de fonctionner et ses rendez-vous passés ou annulés seront supprimés. S'il a des rendez-vous à venir, désactivez-le plutôt." confirmLabel="Supprimer" destructive loading={pending} onConfirm={remove} />
    </div>
  );
}
