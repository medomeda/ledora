"use client";
import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { reauthAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Ressaisie du mot de passe avant une action sensible. Une action refusée avec `reauth: true` appelle `requestReauth()` :
 * la fenêtre s'ouvre, et la promesse se résout à `true` une fois le mot de passe confirmé (l'action est alors relancée).
 */
let open: ((resolve: (ok: boolean) => void) => void) | null = null;

export function requestReauth(): Promise<boolean> {
  return new Promise((resolve) => (open ? open(resolve) : resolve(false)));
}

/** Enveloppe une Server Action : si elle exige une ressaisie du mot de passe, on la demande puis on relance l'action une fois. */
export function withReauth<A extends unknown[], R extends { ok: boolean; reauth?: boolean }>(fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const r = await fn(...args);
    if (!r.ok && r.reauth && (await requestReauth())) return fn(...args);
    return r;
  };
}

export function ReauthDialog() {
  const [resolver, setResolver] = useState<((ok: boolean) => void) | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Pas de useTransition ici : l'action qui a ouvert cette fenêtre est elle-même une transition en attente, et React les « emmêle »
  // (l'indicateur resterait bloqué en chargement jusqu'à la fin de l'action d'origine). Un simple état suffit.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    open = (resolve) => { setPassword(""); setError(null); setResolver(() => resolve); };
    return () => { open = null; };
  }, []);
  const close = (ok: boolean) => { resolver?.(ok); setResolver(null); setPassword(""); };
  return (
    <Dialog open={!!resolver} onOpenChange={(o) => { if (!o) close(false); }}>
      <DialogContent title="Confirmez votre mot de passe" description="Action sensible : par sécurité, nous vérifions que c'est bien vous. Vous ne serez plus sollicité pendant 15 minutes.">
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setError(null); setPending(true); try { const r = await reauthAction({ password }); if (r.ok) close(true); else setError(r.error); } catch { setError("Connexion impossible. Réessayez."); } finally { setPending(false); } }}>
          <Field label="Mot de passe" htmlFor="reauth-password" error={error ?? undefined}>
            <Input id="reauth-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => close(false)}>Annuler</Button>
            <Button type="submit" loading={pending} disabled={!password}><ShieldCheck /> Confirmer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
