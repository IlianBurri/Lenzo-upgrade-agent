# 9. Lenzo dauerhaft laufen lassen (Laptop zu, Steuerung vom Handy)

Lokal läuft Lenzo nur, solange dein Laptop an ist. Damit Läufe und Zeitpläne weiterlaufen
und du sie vom Handy aus steuern kannst, kommt Lenzo auf einen Rechner, der immer an ist.
Zwei Wege, beide mit Docker:

| | Weg A: eigener Server | Weg B: Gerät zu Hause + Tailscale |
|---|---|---|
| Wo | Gemieteter Server (VPS), z. B. Hetzner oder Infomaniak | Alter PC, Mini-PC oder Raspberry Pi 5 |
| Kosten | ca. 5 bis 10 CHF pro Monat | Strom, Tailscale ist für Private gratis |
| Erreichbar | Über deine Domain mit HTTPS, von überall | Nur von deinen eigenen Geräten im Tailscale-Netz |
| Sicherheit | Öffentlich im Internet, geschützt durch Passwort und HTTPS | Nicht öffentlich, am sichersten |

Der Agent führt Befehle nur **im Container** aus, nie direkt auf dem Server.
Geheimnisse wie das Dashboard-Passwort und das GitHub-Token sieht der Agent nie.

## Was du vorbereitest (beide Wege)

1. **Claude-Token** auf deinem Laptop erzeugen (dort, wo `claude` angemeldet ist):
   ```bash
   claude setup-token
   ```
   Das Token gilt für dein Abo und ist nur für dich gedacht. Sobald andere Lenzo nutzen,
   brauchst du stattdessen einen API-Key von console.anthropic.com.
2. **GitHub-Token** (für private Repos): github.com → Settings → Developer settings →
   Fine-grained tokens → nur die gewünschten Repos, Berechtigung «Contents: Read-only».
3. **Passwort** für das Dashboard, mindestens 12 Zeichen, am besten aus dem Passwort-Manager.

## Weg A: eigener Server mit HTTPS

1. Server mieten (Ubuntu 24.04, 2 GB RAM reichen, mit Browser-Tests 4 GB).
2. Bei deinem Domain-Anbieter einen A-Eintrag setzen, z. B. `lenzo.deinedomain.ch` → IP des Servers.
3. Auf dem Server:
   ```bash
   curl -fsSL https://get.docker.com | sh
   git clone https://github.com/IlianBurri/Lenzo-upgrade-agent.git lenzo && cd lenzo
   cp .env.example .env && nano .env
   ```
   In `.env`: `LENZO_PASSWORD`, `CLAUDE_CODE_OAUTH_TOKEN`, `GITHUB_TOKEN`, `LENZO_DOMAIN=lenzo.deinedomain.ch`,
   `LENZO_TRUST_PROXY=1` und `LENZO_ALLOWED_HOSTS=lenzo.deinedomain.ch`.
4. Starten:
   ```bash
   docker compose --profile https up -d --build
   ```
   Caddy holt das HTTPS-Zertifikat automatisch. Danach `https://lenzo.deinedomain.ch` öffnen.
5. Firewall: nur die Ports 22, 80 und 443 offen lassen (`ufw allow 22,80,443/tcp && ufw enable`).

## Weg B: Gerät zu Hause mit Tailscale

1. Docker und [Tailscale](https://tailscale.com/download) auf dem Gerät installieren, mit `tailscale up` anmelden.
2. Tailscale auch auf dem Handy installieren und mit demselben Konto anmelden.
3. Auf dem Gerät:
   ```bash
   git clone https://github.com/IlianBurri/Lenzo-upgrade-agent.git lenzo && cd lenzo
   cp .env.example .env && nano .env          # LENZO_PASSWORD, CLAUDE_CODE_OAUTH_TOKEN, GITHUB_TOKEN
   docker compose up -d --build
   tailscale serve --bg 4317
   ```
4. `tailscale serve status` zeigt die Adresse, z. B. `https://mein-pc.tail1234.ts.net`.
   Die öffnest du auf dem Handy. Sie ist nur in deinem Tailscale-Netz erreichbar.
   Falls `tailscale serve` HTTPS ablehnt: in der Tailscale-Verwaltung unter DNS «MagicDNS» und
   «HTTPS Certificates» einschalten.
5. In `.env` zusätzlich `LENZO_TRUST_PROXY=1` (Tailscale leitet weiter) und
   `LENZO_ALLOWED_HOSTS=mein-pc.tail1234.ts.net` (deine Adresse aus Schritt 4) setzen,
   dann `docker compose up -d`.

### Gerät wach halten

Ein PC oder Laptop geht sonst irgendwann schlafen, und dann laufen keine Jobs:

```bash
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
```

Bei einem Laptop zusätzlich in `/etc/systemd/logind.conf` diese Zeilen setzen, damit Zuklappen
ihn nicht schlafen legt, danach `sudo systemctl restart systemd-logind`:

```
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
```

Docker und Tailscale starten nach einem Neustart von selbst, Lenzo wegen `restart: unless-stopped` auch.

## Weg B auf Proxmox

Auf einem Proxmox-Server bekommt Lenzo eine eigene **VM**. Eine VM ist besser als ein LXC-Container:
Der Agent führt Befehle aus, und eine VM ist vom Proxmox-Host vollständig getrennt (ein LXC teilt
sich den Kernel mit dem Host). Docker und Tailscale laufen in der VM ohne Sonderkonfiguration.

1. **VM anlegen** (Proxmox-Oberfläche → «Create VM»):
   - ISO: Debian 12 (netinst) oder Ubuntu Server 24.04
   - 2 vCPU, 4 GB RAM (mit Browser-Tests), 32 GB Disk, Netzwerk «vmbr0»
   - Bei der Installation: SSH-Server an, keine Desktop-Umgebung
   - In den VM-Optionen «Start at boot» einschalten, damit Lenzo nach einem Neustart des Hosts wieder läuft
   - Optional unter «Options → QEMU Guest Agent» einschalten und in der VM `sudo apt install qemu-guest-agent`
2. **Per SSH in die VM**, dann wie bei Weg B: Docker, Tailscale, `git clone`, `.env`, `docker compose up -d --build`,
   `tailscale serve --bg 4317`. Den Abschnitt «Gerät wach halten» brauchst du nicht.
3. **Backups**: In Proxmox unter «Datacenter → Backup» einen täglichen Job für die VM anlegen.
   Damit sind auch alle Lenzo-Daten (Volume `lenzo-data`) gesichert.

**Alternative LXC-Container** (spart etwas RAM, ist aber weniger getrennt): unprivilegierter Debian-12-Container
mit den Optionen `nesting=1,keyctl=1`. Für Tailscale zusätzlich auf dem Proxmox-Host in
`/etc/pve/lxc/<ID>.conf`:

```
lxc.cgroup2.devices.allow: c 10:200 rwm
lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file
```

## Auf dem Handy

- Adresse öffnen und mit dem Passwort anmelden. Die Sitzung hält 30 Tage.
- **iPhone:** Teilen → «Zum Home-Bildschirm». **Android:** Menü → «App installieren».
  Lenzo öffnet sich dann ohne Browserleiste wie eine App.
- Repos fügst du dort mit «Von GitHub klonen» hinzu, Ordner auf dem Server gibt es ja keine.

## GitHub-Anmeldung im Dashboard

Damit du dich unter **Einstellungen → GitHub** per Knopfdruck anmelden und Repos aus einer Liste
wählen kannst, braucht Lenzo einmalig eine OAuth-App:

1. github.com → Settings → Developer settings → **OAuth Apps → New OAuth App**
2. Name `Lenzo`, Homepage URL und Authorization callback URL: die Adresse deines Dashboards
   (z. B. `https://revel.tail342b4e.ts.net`)
3. Nach dem Anlegen **Enable Device Flow** anhaken und speichern
4. Die **Client ID** (kein Secret nötig) in `.env` als `LENZO_GITHUB_CLIENT_ID=` eintragen,
   dann `docker compose up -d --force-recreate`

Die Anmeldung fragt nach dem Bereich `repo`. Das erlaubt Lesen und Schreiben in deinen Repos,
GitHub bietet für OAuth-Apps keinen reinen Lesezugriff auf private Repos. Das Token liegt nur auf
dem Server (`/data/github.json`, Rechte 600), der Agent sieht es nie. Widerrufen kannst du es
jederzeit unter github.com → Settings → Applications.

## Codex als zweiter Anbieter

Agents können statt Claude auch OpenAI Codex nutzen (Agents → Anbieter «Codex»). Anmeldung, eines von beiden:

- **API-Key:** `OPENAI_API_KEY=` in `.env`, dann `docker compose up -d --force-recreate`.
- **ChatGPT-Abo:** Codex meldet sich interaktiv mit Browser an. Auf einem Server ohne Browser
  kannst du dich auf deinem Laptop anmelden (`codex`, «Sign in with ChatGPT») und die Datei
  `~/.codex/auth.json` in den Container kopieren. Das ist nicht offiziell dokumentiert, ungetestet:
  ```bash
  docker compose cp ~/.codex/auth.json lenzo:/home/node/.codex/auth.json
  ```
  Behandle die Datei wie ein Passwort.

Codex meldet keine Kosten in Dollar; das Budget eines Agents greift bei Codex nicht.

## Projekte mit Browser-Tests

Braucht ein Check einen Browser (wie der Smoke-Test von EMBERFALL), in `.env` `WITH_BROWSER=true`
setzen und neu bauen: `docker compose up -d --build`. Das Image wird dadurch rund 500 MB grösser.

## Wartung

```bash
docker compose logs -f lenzo       # Live-Log des Servers
git pull && docker compose up -d --build   # Lenzo aktualisieren
docker compose down                # stoppen (Daten bleiben im Volume lenzo-data)
```

Die Daten (Repos, Agents, Jobs, Läufe) liegen im Docker-Volume `lenzo-data`.
Vor dem 9. Dezember 2026 hiess es `relvo-data`. Wer schon Daten darin hat, kopiert sie einmal um, bevor er den neuen
Stand startet: `docker run --rm -v relvo_relvo-data:/from -v lenzo_lenzo-data:/to alpine cp -a /from/. /to/`.
Die alten Namen der Umgebungsvariablen (`RELVO_…`) gelten weiter.
Sichern: `docker run --rm -v lenzo_lenzo-data:/data -v "$PWD":/backup alpine tar czf /backup/lenzo-backup.tgz -C /data .`

## Was bewusst (noch) nicht geht

- Branches werden im Container erstellt, aber **nicht gepusht**. Ergebnisse siehst du im Dashboard
  (Report und Diff). Push und Pull Requests kommen mit der GitHub-Anmeldung (Etappe B).
- Ein Benutzerkonto, ein Passwort. Für mehrere Personen braucht es später echte Benutzer.
