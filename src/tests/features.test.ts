import { afterEach, describe, expect, it } from "vitest";
import { canResetDemo, DEMO_ACCOUNTS, DEMO_PASSWORD, isDemoMode } from "@/lib/demo";
import { getFeatures } from "@/lib/features";

describe("drapeaux de fonctionnalités", () => {
  afterEach(() => {
    delete process.env.LEADORA_FEATURE_AI;
    delete process.env.LEADORA_FEATURE_ASSISTANT;
    delete process.env.LEADORA_FEATURE_PUBLICATIONS;
  });

  it("par défaut : IA du workflow active, module Assistant et Publications au chaud", () => {
    expect(getFeatures()).toEqual({ publications: false, ai: true, assistant: false });
  });

  it("se règlent par variable d'environnement", () => {
    process.env.LEADORA_FEATURE_AI = "0";
    process.env.LEADORA_FEATURE_ASSISTANT = "1";
    process.env.LEADORA_FEATURE_PUBLICATIONS = "1";
    expect(getFeatures()).toEqual({ publications: true, ai: false, assistant: true });
  });
});

describe("mode test (démonstration)", () => {
  const set = (env: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  const save = { ...process.env };
  afterEach(() => { process.env = { ...save }; });

  it("est actif par défaut en développement et se coupe avec LEADORA_DEMO_MODE=0", () => {
    set({ NODE_ENV: "development", LEADORA_DEMO_MODE: undefined });
    expect(isDemoMode()).toBe(true);
    set({ LEADORA_DEMO_MODE: "0" });
    expect(isDemoMode()).toBe(false);
  });

  it("n'est actif en production que s'il est demandé explicitement", () => {
    set({ NODE_ENV: "production", LEADORA_DEMO_MODE: undefined });
    expect(isDemoMode()).toBe(false);
    set({ LEADORA_DEMO_MODE: "1" });
    expect(isDemoMode()).toBe(true);
  });

  it("n'autorise la remise à zéro qu'en mode test ET avec LEADORA_ALLOW_DEMO_RESET=1", () => {
    set({ NODE_ENV: "production", LEADORA_DEMO_MODE: "1", LEADORA_ALLOW_DEMO_RESET: undefined });
    expect(canResetDemo()).toBe(false);
    set({ LEADORA_ALLOW_DEMO_RESET: "1" });
    expect(canResetDemo()).toBe(true);
    set({ LEADORA_DEMO_MODE: "0" });
    expect(canResetDemo()).toBe(false);
  });

  it("liste des comptes fictifs cohérents avec le jeu de démonstration", () => {
    expect(DEMO_ACCOUNTS.map((a) => a.email)).toContain("admin@leadora.app");
    expect(DEMO_PASSWORD).toBe("Leadora2026");
  });
});

describe("mode test : administrateur personnalisé", () => {
  const saved = { e: process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL, p: process.env.LEADORA_BOOTSTRAP_ADMIN_PASSWORD, n: process.env.LEADORA_BOOTSTRAP_ADMIN_NAME };
  const restore = () => { for (const [k, v] of [["LEADORA_BOOTSTRAP_ADMIN_EMAIL", saved.e], ["LEADORA_BOOTSTRAP_ADMIN_PASSWORD", saved.p], ["LEADORA_BOOTSTRAP_ADMIN_NAME", saved.n]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };

  it("remplace le compte administrateur public, avec un mot de passe qui fonctionne", async () => {
    const { customAdmin, demoAccounts } = await import("@/lib/demo");
    const { verifyPassword } = await import("@/lib/auth/password");
    const { emptyState } = await import("@/server/db/store");
    const { seed } = await import("@/server/db/seed");
    try {
      delete process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL;
      expect(customAdmin()).toBeNull();
      expect(demoAccounts().map((a) => a.email)).toContain("admin@leadora.app");

      process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL = " Moi@Exemple.COM ";
      process.env.LEADORA_BOOTSTRAP_ADMIN_PASSWORD = "mot-de-passe-solide-1";
      process.env.LEADORA_BOOTSTRAP_ADMIN_NAME = "Ahmed Traoré";
      expect(customAdmin()).toEqual({ email: "moi@exemple.com", password: "mot-de-passe-solide-1", name: "Ahmed Traoré" });
      expect(demoAccounts().map((a) => a.email)).not.toContain("admin@leadora.app");

      const s = emptyState();
      seed(s);
      expect(s.users.some((u) => u.email === "admin@leadora.app")).toBe(false);
      const admin = s.users.find((u) => u.email === "moi@exemple.com")!;
      expect(admin).toMatchObject({ role: "admin", firstName: "Ahmed", lastName: "Traoré", emailVerified: true });
      expect(verifyPassword("mot-de-passe-solide-1", s.accounts.find((a) => a.userId === admin.id)!.password!)).toBe(true);
      expect(verifyPassword("Leadora2026", s.accounts.find((a) => a.userId === admin.id)!.password!)).toBe(false);
      // Les autres comptes fictifs restent disponibles.
      expect(s.users.some((u) => u.email === "demo@leadora.app")).toBe(true);
    } finally { restore(); }
  });

  it("ignore une configuration invalide (mot de passe court, adresse d'un compte fictif)", async () => {
    const { customAdmin } = await import("@/lib/demo");
    try {
      process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL = "moi@exemple.com";
      process.env.LEADORA_BOOTSTRAP_ADMIN_PASSWORD = "court";
      expect(customAdmin()).toBeNull();
      process.env.LEADORA_BOOTSTRAP_ADMIN_PASSWORD = "mot-de-passe-solide-1";
      process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL = "demo@leadora.app";
      expect(customAdmin()).toBeNull();
      process.env.LEADORA_BOOTSTRAP_ADMIN_EMAIL = "pas-une-adresse";
      expect(customAdmin()).toBeNull();
    } finally { restore(); }
  });
});
