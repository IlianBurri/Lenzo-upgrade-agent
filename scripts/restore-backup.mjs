// Backup entschlüsseln: node scripts/restore-backup.mjs <datei.sealed> <ausgabe.json>
// Liest die Schlüssel aus LENZO_BACKUP_PUBLIC_KEY und LENZO_BACKUP_PRIVATE_KEY (nur in deinem eigenen Terminal setzen).
// Die Ausgabe enthält alle Einträge mit kind, id und data. Zurückspielen geht pro Eintrag mit
// «insert into relvo_docs (kind, id, data) values (...) on conflict do update».
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const [file, out] = process.argv.slice(2);
const { LENZO_BACKUP_PUBLIC_KEY: pub, LENZO_BACKUP_PRIVATE_KEY: priv } = process.env;
if (!file || !out || !pub || !priv) { console.error("Aufruf: node scripts/restore-backup.mjs <datei.sealed> <ausgabe.json>, mit LENZO_BACKUP_PUBLIC_KEY und LENZO_BACKUP_PRIVATE_KEY gesetzt"); process.exit(1); }
const sodium = createRequire(import.meta.url)("libsodium-wrappers");
await sodium.ready;
const v = sodium.base64_variants.ORIGINAL;
const plain = sodium.crypto_box_seal_open(sodium.from_base64(readFileSync(file, "utf8").trim(), v), sodium.from_base64(pub, v), sodium.from_base64(priv, v));
const data = JSON.parse(sodium.to_string(plain));
writeFileSync(out, JSON.stringify(data, null, 2));
console.log(`${data.docs.length} Einträge vom ${data.at} nach ${out} geschrieben.`);
