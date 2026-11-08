# Ein eigener Computer für den Agent (Oracle Always Free)

Ziel: ein Server mit Linux-Desktop, auf dem Lenzo später arbeiten kann. Du schaust ihm im Browser zu,
auch vom Handy. Alles im Gratis-Angebot von Oracle, ohne monatliche Kosten.

| | |
|---|---|
| Rechner | Ampere A1 (ARM), bis 4 Kerne und 24 GB RAM, 200 GB Speicher, dauerhaft gratis |
| Desktop | Container «webtop» (Ubuntu mit Xfce), läuft direkt im Browser |
| Zugang | Nur über Tailscale (privates Netz deiner Geräte). Kein Port offen im Internet |
| Dauer | etwa 45 Minuten |

> Lenzo nutzt den Server noch nicht. Erst wenn der Server läuft, baue ich im Builder
> den Bereich «Agent zusehen». Bis dahin ist das eine Vorbereitung.

## 1. Oracle-Konto anlegen (machst du selbst)

1. Auf [oracle.com/cloud/free](https://www.oracle.com/cloud/free/) «Start for free».
2. **Heimatregion** gut wählen, sie lässt sich nie mehr ändern: **Switzerland North (Zurich)**.
   Gratis-Server gibt es nur in der Heimatregion.
3. Oracle will eine Kreditkarte zur Prüfung. Im Free Tier wird sie nicht belastet, solange du das Konto
   **nicht** auf «Pay As You Go» umstellst.

## 2. Server anlegen

Im Menü **Compute → Instances → Create instance**:

| Feld | Wert |
|---|---|
| Name | `lenzo-agent` |
| Image | **Canonical Ubuntu 24.04** (die Variante für aarch64 wird automatisch gewählt) |
| Shape | **Ampere → VM.Standard.A1.Flex**, 4 OCPU, 24 GB Speicher |
| Netzwerk | Neues VCN mit öffentlichem Subnetz, öffentliche IP **ja** (nur für die Einrichtung) |
| SSH-Schlüssel | «Generate a key pair», beide Dateien herunterladen und gut aufbewahren |
| Boot volume | 100 GB reichen (gratis sind insgesamt 200 GB) |

Meldung **«Out of capacity»**: Oracle hat in Zürich gerade keine freien ARM-Rechner. Später nochmals
versuchen (früh morgens klappt es oft) oder vorerst 2 OCPU und 12 GB nehmen.

## 3. Einloggen und Grundschutz

Auf deinem PC in PowerShell (Pfad zum heruntergeladenen Schlüssel anpassen, IP steht bei der Instanz):

```bash
ssh -i C:\Users\Ilian\Downloads\ssh-key.key ubuntu@<öffentliche-IP>
```

Auf dem Server:

```bash
sudo apt update && sudo apt -y full-upgrade && sudo apt -y install unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades
```

Sicherheitsupdates kommen damit automatisch.

## 4. Tailscale: privater Zugang von PC und Handy

Tailscale ist für Private gratis (bis 100 Geräte). Der Server ist danach nur noch von deinen eigenen
Geräten erreichbar.

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh
```

Den Link, der erscheint, im Browser öffnen und mit deinem Konto bestätigen. Dann Tailscale auch auf
PC und Handy installieren (App Store / Play Store) und mit demselben Konto anmelden.

Test vom PC: `ssh ubuntu@lenzo-agent` (ohne Schlüssel, Tailscale prüft dich).

**Klappt das, öffentlichen Zugang schliessen:** in Oracle unter **Networking → Virtual Cloud Networks →
dein VCN → Security Lists → Default** die Regel für Port 22 löschen. Ab jetzt ist kein Port mehr offen.

## 5. Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu
exit
```

Docker soll nach einem Neustart erst nach Tailscale starten, sonst findet es die Adresse nicht
(einloggen und diese Zeilen ausführen):

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
printf "[Unit]\nAfter=tailscaled.service\nWants=tailscaled.service\n" | sudo tee /etc/systemd/system/docker.service.d/tailscale.conf
sudo systemctl daemon-reload
```

Danach neu einloggen (`ssh ubuntu@lenzo-agent`), damit die Gruppe greift. Test: `docker run --rm hello-world`.

## 6. Der Desktop

```bash
mkdir -p ~/desktop && cd ~/desktop
cat > compose.yml <<'EOF'
services:
  desktop:
    image: lscr.io/linuxserver/webtop:ubuntu-xfce
    container_name: lenzo-desktop
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=Europe/Zurich
      - CUSTOM_USER=ilian
      - PASSWORD=${DESKTOP_PASSWORD}
    volumes:
      - ./config:/config
    ports:
      # nur im Tailscale-Netz erreichbar, nicht im Internet
      - "TAILSCALE_IP:3001:3001"
    shm_size: "2gb"
    security_opt:
      - seccomp:unconfined
    restart: unless-stopped
EOF
```

Die Zeile bei `ports` braucht die Tailscale-Adresse des Servers statt des Platzhalters:

```bash
TSIP=$(tailscale ip -4) && sed -i "s/TAILSCALE_IP/$TSIP/" compose.yml
```

Passwort festlegen (nur auf dem Server, nirgends sonst) und starten:

```bash
read -s -p "Desktop-Passwort: " P && echo "DESKTOP_PASSWORD=$P" > .env && chmod 600 .env && unset P
docker compose up -d
```

Öffnen auf PC oder Handy (Tailscale an): **https://lenzo-agent:3001**. Die Warnung zum Zertifikat
einmal bestätigen (eigenes Zertifikat des Containers, die Verbindung läuft trotzdem verschlüsselt
durch Tailscale). Dann mit `ilian` und deinem Passwort anmelden.

## 7. Was du nicht tun solltest

- Keine Tokens, Passwörter oder Browser-Logins im Desktop speichern. Der Agent wird dort Befehle
  ausführen und könnte sie sehen.
- Den Port 3001 nie in Oracle freigeben. Wenn du von unterwegs zugreifen willst: Tailscale-App an.
- Das Konto nicht auf «Pay As You Go» umstellen, ausser du willst bewusst zahlen.

## 8. Gut zu wissen

- **Untätige Server:** Oracle kann Gratis-Server zurückholen, die eine Woche lang fast nichts tun
  (CPU, Netzwerk und Speicher unter 20 %). Du bekommst vorher eine E-Mail. Wenn der Agent regelmässig
  arbeitet, passiert das nicht.
- **Neu starten:** `cd ~/desktop && docker compose restart`
- **Aktualisieren:** `cd ~/desktop && docker compose pull && docker compose up -d`
- **Alles weg:** Instanz in Oracle «Terminate» mit «Delete boot volume».

## Wenn der Server läuft

Sag mir Bescheid. Dann baue ich im Builder den Bereich «Agent zusehen» und die Verbindung, über die
Lenzo auf dem Server arbeitet. Wie sich Lenzo dort anmeldet, ohne dass ein offener Port nötig ist,
plane ich dann mit dir.
