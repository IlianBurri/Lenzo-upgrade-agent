# Lenzo-Relay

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
