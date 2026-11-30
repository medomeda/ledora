"use client";
import { ExternalLink, Eye, EyeOff, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { removeAiKeyAction, saveAiKeyAction, setAiModelAction } from "@/actions/ai-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { VENDORS, vendorInfo } from "@/services/ai/vendors";
import type { AiVendor } from "@/types/domain";

interface Props {
  current: { vendor: AiVendor; model: string; keyHint: string } | null;
  /** Quota de la plateforme : affiché pour comparer. */
  usage: { used: number; limit: number | null };
}

/** Choix du modèle de langage : quota inclus dans l'offre, ou clé personnelle chez le fournisseur de son choix. */
export function AiSettingsForm({ current, usage }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(!current);
  const [vendor, setVendor] = useState<AiVendor>(current?.vendor ?? "anthropic");
  const [model, setModel] = useState(current?.model ?? vendorInfo(current?.vendor ?? "anthropic").defaultModel);
  const [apiKey, setApiKey] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmRemove, setConfirmRemove] = useState(false);
  const info = vendorInfo(vendor);

  const pickVendor = (v: AiVendor) => { setVendor(v); setModel(vendorInfo(v).defaultModel); setErrors({}); };
  const save = () => start(async () => {
    setErrors({});
    const r = await saveAiKeyAction({ vendor, model, apiKey });
    if (r.ok) { toast.success("Clé vérifiée et enregistrée. L'IA utilise maintenant votre modèle."); setApiKey(""); setEditing(false); router.refresh(); }
    else { setErrors(r.fieldErrors ?? { _: r.error }); }
  });
  const remove = () => start(async () => { const r = await removeAiKeyAction(); if (r.ok) { toast.success("Clé supprimée. L'IA repasse sur le quota de votre offre."); setConfirmRemove(false); setEditing(true); setApiKey(""); router.refresh(); } else toast.error(r.error); });
  const changeModel = (m: string) => start(async () => { const r = await setAiModelAction({ model: m }); if (r.ok) { toast.success("Modèle mis à jour."); router.refresh(); } else toast.error(r.fieldErrors?.model ?? r.error); });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={`rounded-xl border p-4 ${current ? "" : "border-primary/50 bg-muted/40"}`}>
          <p className="flex items-center gap-2 text-sm font-medium">Quota inclus {!current && <Badge tone="success">Utilisé</Badge>}</p>
          <p className="mt-1 text-sm text-muted-foreground">Rien à configurer. {usage.limit === null ? "Utilisation illimitée avec votre offre." : `${usage.used} / ${usage.limit} générations ce mois-ci.`}</p>
        </div>
        <div className={`rounded-xl border p-4 ${current ? "border-primary/50 bg-muted/40" : ""}`}>
          <p className="flex items-center gap-2 text-sm font-medium">Mon propre modèle {current && <Badge tone="success">Utilisé</Badge>}</p>
          <p className="mt-1 text-sm text-muted-foreground">Votre clé d&apos;API, le modèle de votre choix, sans limite de quota. Les coûts sont facturés par votre fournisseur.</p>
        </div>
      </div>

      {current && !editing ? (
        <div className="space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-medium"><KeyRound className="size-4" aria-hidden />{vendorInfo(current.vendor).label}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">Clé se terminant par <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{current.keyHint}</code></p>
            </div>
            <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setEditing(true)}>Remplacer la clé</Button><Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmRemove(true)}><Trash2 /> Supprimer</Button></div>
          </div>
          <Field label="Modèle" htmlFor="ai-model-now">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const m = (new FormData(e.currentTarget).get("model") as string).trim(); if (m && m !== current.model) changeModel(m); }}>
              <Input id="ai-model-now" name="model" defaultValue={current.model} list="ai-models-now" maxLength={100} className="h-9" />
              <datalist id="ai-models-now">{vendorInfo(current.vendor).models.map((m) => <option key={m} value={m} />)}</datalist>
              <Button type="submit" size="sm" variant="outline" loading={pending}>Changer</Button>
            </form>
          </Field>
        </div>
      ) : (
        <form className="space-y-4 rounded-xl border p-4" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fournisseur" htmlFor="ai-vendor"><Select id="ai-vendor" value={vendor} onChange={(e) => pickVendor(e.target.value as AiVendor)}>{VENDORS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</Select></Field>
            <Field label="Modèle" htmlFor="ai-model" error={errors.model} hint="Choisissez dans la liste ou saisissez un autre nom de modèle.">
              <Input id="ai-model" value={model} list="ai-models" maxLength={100} onChange={(e) => setModel(e.target.value)} />
              <datalist id="ai-models">{info.models.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
          </div>
          <Field label="Clé d'API" htmlFor="ai-key" error={errors.apiKey} hint={<>Créez-la sur <a href={info.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">{info.label.split(" (")[0]} <ExternalLink className="size-3" /></a>{info.keyPrefix ? ` — elle commence par « ${info.keyPrefix} ».` : "."}</>}>
            <div className="relative">
              <Input id="ai-key" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={apiKey} placeholder={info.keyPrefix ? `${info.keyPrefix}…` : "Collez votre clé"} onChange={(e) => setApiKey(e.target.value)} className="pr-11 font-mono text-sm" />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Masquer la clé" : "Afficher la clé"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:text-foreground">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
            </div>
          </Field>
          {errors._ && <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">{errors._}</p>}
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />Votre clé est testée auprès du fournisseur, puis chiffrée sur nos serveurs. Elle n&apos;est jamais affichée en entier ni partagée. Aucune donnée de vos prospects n&apos;est envoyée au modèle : seulement le contenu de vos quiz et le contexte de votre activité.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={pending} disabled={apiKey.trim().length < 10 || !model.trim()}>Tester et enregistrer</Button>
            {current && <Button type="button" variant="outline" onClick={() => { setEditing(false); setApiKey(""); setErrors({}); }}>Annuler</Button>}
          </div>
        </form>
      )}
      <ConfirmDialog open={confirmRemove} onOpenChange={setConfirmRemove} title="Supprimer votre clé d'API ?" description="La clé est effacée de nos serveurs. L'IA repasse sur le quota inclus dans votre offre." confirmLabel="Supprimer la clé" destructive loading={pending} onConfirm={remove} />
    </div>
  );
}
