"use client";
import { useEffect } from "react";
import { keepAliveAction } from "@/actions/auth";

/**
 * Inactivité de l'équipe (administration) : la session expire après `idleMs` sans activité. Ce composant
 *  - signale au serveur, toutes les 5 minutes au plus, que la personne est présente (souris, clavier, défilement),
 *    pour qu'une lecture longue sans requête ne soit pas prise pour de l'inactivité ;
 *  - recharge la page quand le délai est écoulé : le serveur constate l'expiration et affiche la connexion (rien ne reste à l'écran).
 */
export function IdleWatcher({ idleMs }: { idleMs: number }) {
  useEffect(() => {
    let lastInput = Date.now();
    let lastPing = Date.now();
    const onInput = () => {
      lastInput = Date.now();
      if (lastInput - lastPing > 5 * 60_000) {
        lastPing = lastInput;
        void keepAliveAction().then((r) => { if (!r.ok) window.location.assign("/login?expired=1"); }).catch(() => {});
      }
    };
    const events = ["mousemove", "keydown", "pointerdown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    const timer = window.setInterval(() => { if (Date.now() - lastInput > idleMs) window.location.reload(); }, 30_000);
    return () => { events.forEach((e) => window.removeEventListener(e, onInput)); window.clearInterval(timer); };
  }, [idleMs]);
  return null;
}
