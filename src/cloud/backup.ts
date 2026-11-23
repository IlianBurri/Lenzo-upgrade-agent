// Tägliches Backup der Datenbank in ein privates GitHub-Repo (Supabase Gratis-Plan hat keine Backups).
// Verschlüsselt als libsodium «sealed box» mit einem öffentlichen Schlüssel: Lenzo kann Backups schreiben,
// aber nicht lesen. Entschlüsseln geht nur mit dem privaten Schlüssel, den nur der Admin hat
// (Schlüssel erzeugen: scripts/backup-keys.mjs, wiederherstellen: scripts/restore-backup.mjs).
// shortcut: Logzeilen der Läufe (relvo_log) sind nicht dabei und alte Backups werden nie gelöscht.
// Reicht, solange die Datenbank klein ist. Bei vielen Läufen Logs dazunehmen und nach 30 Tagen aufräumen.
import { createRequire } from "node:module";
import type { Db } from "./db.js";

const sodium = createRequire(import.meta.url)("libsodium-wrappers") as typeof import("libsodium-wrappers");
const B64 = () => sodium.base64_variants.ORIGINAL;

export interface BackupFile { version: 1; at: string; docs: { kind: string; id: string; data: unknown }[] }

export async function sealBackup(db: Db, publicKey: string, at = new Date().toISOString()): Promise<string> {
  await sodium.ready;
  const file: BackupFile = { version: 1, at, docs: await db.dump() };
  return sodium.to_base64(sodium.crypto_box_seal(sodium.from_string(JSON.stringify(file)), sodium.from_base64(publicKey, B64())), B64());
}

export async function openBackup(sealed: string, publicKey: string, privateKey: string): Promise<BackupFile> {
  await sodium.ready;
  const plain = sodium.crypto_box_seal_open(sodium.from_base64(sealed.trim(), B64()), sodium.from_base64(publicKey, B64()), sodium.from_base64(privateKey, B64()));
  return JSON.parse(sodium.to_string(plain));
}

export async function backupKeys(): Promise<{ publicKey: string; privateKey: string }> {
  await sodium.ready;
  const kp = sodium.crypto_box_keypair();
  return { publicKey: sodium.to_base64(kp.publicKey, B64()), privateKey: sodium.to_base64(kp.privateKey, B64()) };
}

/** Pfad im Backup-Repo, ein File pro Tag (ein zweiter Lauf am selben Tag überschreibt es) */
export const backupPath = (at: string) => `backups/${at.slice(0, 10)}.sealed`;
