# Apps mit Login und Datenbank einrichten

Einmalig, etwa 10 Minuten, gratis. Danach gibt es im Builder den Umschalter «App mit Login».

## 1. Supabase-Projekt anlegen

1. Auf [supabase.com/dashboard](https://supabase.com/dashboard) ein neues Projekt anlegen, Name `Lenzo Apps`,
   Region Zürich oder Frankfurt. Das Datenbank-Passwort sicher aufbewahren.
2. Unter **Authentication → Sign In / Providers → Email** den Punkt **Confirm email** ausschalten.
   Sonst bräuchte jede Registrierung eine E-Mail, und im Gratis-Tarif gehen nur wenige pro Stunde raus.

## 2. Drei Werte in Vercel eintragen

Im Vercel-Projekt `lenzo-upgrade-agent` unter **Settings → Environment Variables** (nur dort, nie in den Chat oder ins Repo):

| Name | Wert | Wo in Supabase |
|---|---|---|
| `LENZO_APPS_DATABASE_URL` | Adresse mit deinem Datenbank-Passwort | **Connect → Transaction pooler** (Port 6543) |
| `LENZO_APPS_SUPABASE_URL` | `https://….supabase.co` | **Project Settings → API** |
| `LENZO_APPS_SUPABASE_ANON_KEY` | anon public key | **Project Settings → API Keys** |

Danach einmal neu deployen (leerer Commit, nicht «Redeploy» auf einem alten Deployment).

## Wie es funktioniert

- Jede App bekommt in «Lenzo Apps» eine eigene Datenbank-Rolle und einen eigenen Bereich (Schema). Eine App kommt nicht
  an die Daten einer anderen. Die Zugangsdaten setzt Lenzo direkt im Vercel-Projekt der App, der Agent sieht sie nie.
- Die Tabellen stehen in `lib/schema.js` im Repo der App und werden beim ersten Aufruf angelegt.

## Grenzen

- **Gemeinsame Konten:** Alle Apps teilen sich die Anmeldung von Supabase. Wer sich in App A registriert, kann sich
  mit denselben Daten auch in App B anmelden, sieht dort aber nichts aus App A. Für eigene Apps passt das, für
  Apps, die du an Fremde gibst, sollte jede App ihr eigenes Supabase-Projekt bekommen.
- **Vorschau und Live teilen sich die Daten.** Was du in der Vorschau anlegst, ist auch live da.
- **Gratis-Tarif:** 500 MB insgesamt, und das Projekt pausiert nach 7 Tagen ohne Nutzung (im Supabase-Dashboard wieder starten).
