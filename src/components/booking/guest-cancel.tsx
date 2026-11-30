"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";

/** Annulation par le visiteur (lien secret reçu par e-mail). */
export function GuestCancel({ token }: { token: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/public/rdv/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (res.ok) { setOpen(false); router.refresh(); return; }
      setError(((await res.json()) as { error?: string }).error ?? "Une erreur est survenue.");
    } catch { setError("Connexion impossible. Réessayez."); }
    setBusy(false);
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Annuler le rendez-vous</Button>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Annuler ce rendez-vous ?" description="Le créneau sera libéré. Vous pourrez en réserver un autre à tout moment." confirmLabel="Oui, annuler" destructive loading={busy} onConfirm={cancel} />
    </>
  );
}
