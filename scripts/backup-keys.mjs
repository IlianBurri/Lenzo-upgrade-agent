// Schlüsselpaar für die Backups (src/cloud/backup.ts). Einmal ausführen:
// - Den öffentlichen Schlüssel als LENZO_BACKUP_PUBLIC_KEY in Vercel eintragen.
// - Den privaten Schlüssel sicher aufbewahren (z. B. Passwort-Manager). Ohne ihn lassen sich die Backups nicht lesen.
//   Er gehört nie in Vercel, ins Repo oder in einen Chat.
import { createRequire } from "node:module";
const sodium = createRequire(import.meta.url)("libsodium-wrappers");
await sodium.ready;
const kp = sodium.crypto_box_keypair();
const b64 = (x) => sodium.to_base64(x, sodium.base64_variants.ORIGINAL);
console.log(`Öffentlich (LENZO_BACKUP_PUBLIC_KEY): ${b64(kp.publicKey)}`);
console.log(`Privat (nur für dich, nicht weitergeben): ${b64(kp.privateKey)}`);
