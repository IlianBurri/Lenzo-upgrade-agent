#!/usr/bin/env bash
# Startet Lenzo IDE (Entwicklungs-Build) mit einem Test-Profil, ohne echte Konten:
# Claude und Codex sind Stand-ins (fake-*.mjs), Browser öffnet nichts (xdg-open), Server nur lokal.
# Aufruf: bash ide/extension/test/e2e/start.sh [pfad-zum-vscode-checkout]   (Standard: ~/Dokumente/lenzo-ide)
# Danach: node ide/extension/test/e2e/models.mjs
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
IDE="${1:-$HOME/Dokumente/lenzo-ide}"
E="$HERE/.e2e"
mkdir -p "$E/data/User" "$E/ext" "$E/project/src"
if [ ! -d "$E/project/.git" ]; then
  printf '{ "name": "shop-app", "scripts": { "test": "echo ok" } }\n' > "$E/project/package.json"
  printf 'export const checkout = () => "ok";\n' > "$E/project/src/checkout.ts"
  git -C "$E/project" init -q -b main && git -C "$E/project" add -A && git -C "$E/project" -c user.name=Test -c user.email=test@example.com commit -qm init
fi
cat > "$E/data/User/settings.json" <<JSON
{ "lenzo.claudePath": "$HERE/fake-claude.mjs", "lenzo.codexPath": "$HERE/fake-codex.mjs", "lenzo.serverUrl": "http://127.0.0.1:9",
  "security.workspace.trust.enabled": false, "workbench.startupEditor": "none", "update.mode": "none", "workbench.tips.enabled": false }
JSON
: > "$E/agents.log"
cd "$IDE"
LENZO_E2E_LOG="$E/agents.log" LENZO_E2E_DIR="$E" PATH="$HERE:$PATH" BROWSER="$HERE/xdg-open" \
  setsid nohup ./scripts/run.sh --user-data-dir "$E/data" --extensions-dir "$E/ext" --remote-debugging-port=9333 --disable-workspace-trust --disable-gpu "$E/project" > "$E/ide.log" 2>&1 < /dev/null &
for i in $(seq 1 40); do sleep 2; curl -s 127.0.0.1:9333/json | grep -q workbench && { echo "Lenzo IDE läuft (Debug-Port 9333)"; exit 0; }; done
echo "Lenzo IDE startet nicht, siehe $E/ide.log"; exit 1
