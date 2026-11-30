import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Chiffrement des clés d'API des clients (AES-256-GCM). Une clé n'est JAMAIS stockée en clair, jamais renvoyée au navigateur
 * et jamais écrite dans les journaux : seuls ses 4 derniers caractères sont affichés.
 * La clé de chiffrement dérive de AI_KEYS_SECRET (ou, à défaut, de BETTER_AUTH_SECRET). Changer ce secret rend les clés
 * enregistrées illisibles : les clients doivent alors les saisir de nouveau.
 */
const VERSION = "v1";

function masterSecret(): string {
  const s = process.env.AI_KEYS_SECRET || process.env.BETTER_AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AI_KEYS_SECRET (32 caractères minimum) est obligatoire en production pour chiffrer les clés d'API.");
  return "leadora-dev-secret-ne-pas-utiliser-en-production-0123456789";
}

const aesKey = () => Buffer.from(hkdfSync("sha256", masterSecret(), "leadora", "ai-api-keys", 32));

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Lève une erreur si le texte chiffré est altéré ou si le secret a changé. */
export function decryptSecret(token: string): string {
  const [version, iv, tag, data] = token.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Clé chiffrée illisible.");
  const decipher = createDecipheriv("aes-256-gcm", aesKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** « …abcd » : de quoi reconnaître la clé sans la révéler. */
export const keyHint = (key: string) => key.slice(-4);
