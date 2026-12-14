import { beforeEach, describe, expect, it } from "vitest";
import { deviceLabel } from "@/lib/auth/events";
import { isFresh, policyFor, sessionVerdict, SESSION_POLICY } from "@/lib/auth/policy";
import { formatWait, recordFailure, recordSuccess, resetThrottle, waitMs } from "@/lib/security/throttle";

const T0 = new Date("2026-12-14T09:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("politique de session", () => {
  it("équipe : 30 min d'inactivité, 24 h au plus", () => {
    expect(policyFor("admin")).toBe(SESSION_POLICY.staff);
    expect(policyFor("support")).toBe(SESSION_POLICY.staff);
    expect(sessionVerdict({ role: "admin", createdAt: T0, lastActivity: at(10 * MIN), now: at(39 * MIN) })).toBe("ok");
    expect(sessionVerdict({ role: "admin", createdAt: T0, lastActivity: at(10 * MIN), now: at(41 * MIN) })).toBe("idle");
    // Active en continu, mais connectée depuis plus de 24 h : reconnexion obligatoire.
    expect(sessionVerdict({ role: "readonly", createdAt: T0, lastActivity: at(DAY), now: at(DAY + MIN) })).toBe("max");
  });

  it("clients : 7 jours d'inactivité, 30 jours au plus", () => {
    expect(policyFor("user")).toBe(SESSION_POLICY.client);
    expect(sessionVerdict({ role: "user", createdAt: T0, lastActivity: T0, now: at(3 * DAY) })).toBe("ok"); // 3 jours sans revenir : toujours connecté
    expect(sessionVerdict({ role: "user", createdAt: T0, lastActivity: T0, now: at(7 * DAY + MIN) })).toBe("idle");
    expect(sessionVerdict({ role: "user", createdAt: T0, lastActivity: at(30 * DAY), now: at(30 * DAY + MIN) })).toBe("max");
    expect(sessionVerdict({ role: undefined, createdAt: T0, lastActivity: T0, now: at(HOUR) })).toBe("ok");
  });

  it("action sensible : authentification fraîche pendant 15 min (connexion ou mot de passe ressaisi)", () => {
    expect(isFresh({ createdAt: T0, reauthAt: null, now: at(14 * MIN) })).toBe(true);
    expect(isFresh({ createdAt: T0, reauthAt: null, now: at(16 * MIN) })).toBe(false);
    expect(isFresh({ createdAt: T0, reauthAt: at(HOUR), now: at(HOUR + 10 * MIN) })).toBe(true);
  });
});

describe("anti force brute", () => {
  beforeEach(() => resetThrottle());
  const k = (ip = "1.1.1.1", email = "admin@x.test") => ({ scope: "login", email, ip });

  it("laisse 5 essais, puis impose un délai qui double à chaque échec (15 min au plus)", () => {
    for (let i = 0; i < 4; i++) recordFailure(k(), T0.getTime());
    expect(waitMs(k(), T0.getTime())).toBe(0);
    recordFailure(k(), T0.getTime());
    expect(waitMs(k(), T0.getTime())).toBe(30_000);
    recordFailure(k(), T0.getTime());
    expect(waitMs(k(), T0.getTime())).toBe(60_000);
    for (let i = 0; i < 10; i++) recordFailure(k(), T0.getTime());
    expect(waitMs(k(), T0.getTime())).toBe(15 * MIN);
    expect(formatWait(15 * MIN)).toBe("15 min");
    expect(formatWait(30_000)).toBe("30 s");
  });

  it("un attaquant ne bloque pas le vrai titulaire, qui se connecte depuis une autre adresse IP", () => {
    for (let i = 0; i < 8; i++) recordFailure(k("6.6.6.6"), T0.getTime());
    expect(waitMs(k("6.6.6.6"), T0.getTime())).toBeGreaterThan(0);
    expect(waitMs(k("2.2.2.2"), T0.getTime())).toBe(0);
  });

  it("bloque une adresse IP qui essaie beaucoup de comptes, et un compte attaqué depuis beaucoup d'adresses", () => {
    for (let i = 0; i < 30; i++) recordFailure(k("6.6.6.6", `cible${i}@x.test`), T0.getTime());
    expect(waitMs(k("6.6.6.6", "nouveau@x.test"), T0.getTime())).toBe(15 * MIN);
    for (let i = 0; i < 50; i++) recordFailure(k(`10.0.0.${i}`, "admin@x.test"), T0.getTime());
    expect(waitMs(k("9.9.9.9", "admin@x.test"), T0.getTime())).toBeGreaterThan(0);
  });

  it("une connexion réussie efface le délai de cet appareil", () => {
    for (let i = 0; i < 6; i++) recordFailure(k(), T0.getTime());
    recordSuccess(k());
    expect(waitMs(k(), T0.getTime())).toBe(0);
  });
});

describe("journal des connexions", () => {
  it("décrit l'appareil à partir du navigateur", () => {
    expect(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe("Chrome sur macOS");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari sur iOS");
    expect(deviceLabel(null)).toBe("Appareil inconnu");
  });
});
