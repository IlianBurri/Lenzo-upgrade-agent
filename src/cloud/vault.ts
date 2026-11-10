// Verschlüsselt Zugangsdaten von Kunden (z. B. ein Vercel-Token), bevor sie in die Datenbank gehen.
// Der Schlüssel LENZO_SECRET_KEY liegt nur als Umgebungsvariable bei Vercel, nie im Repo.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export interface Vault {
  seal(text: string): string;
  open(sealed: string): string;
}

/** LENZO_SECRET_KEY: 32 Bytes, base64-kodiert. Erzeugen mit: openssl rand -base64 32 */
export function vaultFromKey(base64Key: string): Vault {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new Error("LENZO_SECRET_KEY muss 32 Bytes lang sein (base64).");
  return {
    seal(text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
    },
    open(sealed) {
      const [iv, tag, data] = sealed.split(".").map((part) => Buffer.from(part, "base64"));
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    },
  };
}
