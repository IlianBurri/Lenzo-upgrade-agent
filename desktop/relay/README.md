# Lenzo-Relay

Zwei Aufgaben: Live-Team und Handy-Seite.

## Live-Team

Leitet Nachrichten zwischen den Mitgliedern eines Live-Teams in Lenzo Desktop weiter. Die Inhalte sind auf den
Rechnern der Mitglieder Ende-zu-Ende verschlüsselt (`desktop/src/liveTeam.ts`); das Relay sieht nur unlesbaren Text,
speichert nichts und vergisst einen Raum, sobald niemand mehr verbunden ist.

```bash
npm install
npm start        # Port 8787, ändern mit PORT=…
npm test
```

In Lenzo: Projekt → Live-Team → «Relay-Adresse», z. B. `ws://localhost:8787` zum Testen oder `wss://…` für einen
gehosteten Dienst. Grenzen: 256 KB pro Nachricht, 32 Verbindungen pro Raum, 60 Nachrichten pro Sekunde und Verbindung.

## Handy-Seite

Dieselbe Adresse zeigt im Browser die Lenzo-Seite fürs Handy (`desktop/handy`) und verbindet sie mit Lenzo auf dem Laptop.

```bash
cd desktop && npm run build:handy     # baut nach desktop/handy/dist
cd relay && npm start                 # findet die Seite dort, sonst HANDY_DIR=…
```

In Lenzo: Einstellungen → Handy → Adresse eintragen, z. B. `http://localhost:8787` zum Ausprobieren im eigenen Browser.
Ein echtes Handy braucht `https://`: ohne gibt der Browser weder Verschlüsselung noch Mitteilungen frei.

**Was der Vermittler aufhebt.** Der Laptop legt den letzten Stand ab, das Handy seine Aufträge, damit nichts verloren geht,
wenn eine Seite gerade weg ist. Alles ist zwischen Handy und Laptop verschlüsselt (AES-GCM, `desktop/src/phoneLine.ts`) und
liegt nur im Arbeitsspeicher. Nach einem Neustart schicken beide Seiten von selbst nochmals, was fehlt. Lenzo erkennt
Doppeltes an der Nummer und führt es nicht zweimal aus. Grenzen und Fristen stehen in `mailbox.mjs`.

**Grenzen.** Pro Internetadresse höchstens 600 Verbindungen, 500 Räume und 96 MB. Das reicht für eine ganze Schule hinter
einer einzigen Adresse und hält jemanden auf, der den Speicher füllen will.

**Was der Betreiber sieht:** dass sich zwei Geräte verbinden, wann, wie viel und von welcher Internetadresse. Keine Inhalte.

**Was er könnte:** Er liefert auch die Seite selbst aus. Wer den Server übernimmt, könnte eine veränderte Seite ausliefern,
die den Code beim Verbinden mitliest. Darum sollte die Adresse der Betreiber von Lenzo oder du selbst in der Hand haben.
Die Seite getrennt vom Vermittler auszuliefern, wäre strenger. Das ist noch nicht vorgesehen: Lenzo nimmt für beides dieselbe
Adresse.

## Für alle betreiben

`Dockerfile` baut Vermittler und Seite in ein Bild (aus `desktop/`: `docker build -f relay/Dockerfile -t lenzo-relay .`).

- **Genau eine Instanz, die immer läuft.** Räume liegen im Arbeitsspeicher: zwei Instanzen würden Handy und Laptop trennen,
  eine schlafende würde Aufträge verlieren. Etwa 512 MB Arbeitsspeicher reichen.
- WebSockets und `https://` macht der Anbieter. `GET /health` antwortet mit `ok`.
- `CLIENT_IP_HEADER`: Kopfeintrag, in den der Anbieter die Internetadresse schreibt, z. B. `fly-client-ip` oder
  `x-forwarded-for`. Nur setzen, wenn wirklich ein Anbieter davor steht. Ohne den Eintrag zählen dort alle als eine Adresse.
- Lenzo bekommt die Adresse beim Bauen mit: `VITE_LENZO_HANDY=https://… npm run build`. Leer heisst, Lenzo fragt danach.
