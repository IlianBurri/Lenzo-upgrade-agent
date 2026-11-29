#!/usr/bin/env bash
# Baut Lenzo IDE für Linux x64 aus Code-OSS (getestet in WSL Ubuntu 24.04).
# Aufruf: bash ide/build/build-linux.sh [schritt]   schritt: fetch | all (Standard)
# Einmalig mit sudo: apt-get install build-essential pkg-config libx11-dev libxkbfile-dev libsecret-1-dev libkrb5-dev python-is-python3 fakeroot rpm
# Ablage im Linux-Dateisystem (schneller als /mnt/c): ~/lenzo-ide-build/{tools,vscode,VSCode-linux-x64}
set -euo pipefail
TAG=1.147.0
NODE=24.22.1
ROOT="$HOME/lenzo-ide-build"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NODE_DIR="$ROOT/tools/node-v$NODE-linux-x64"
STEP="${1:-all}"

mkdir -p "$ROOT/tools"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  cd "$ROOT/tools"
  curl -fsSLO "https://nodejs.org/dist/v$NODE/node-v$NODE-linux-x64.tar.xz"
  curl -fsSL "https://nodejs.org/dist/v$NODE/SHASUMS256.txt" | grep " node-v$NODE-linux-x64.tar.xz\$" | sha256sum -c -
  tar xf "node-v$NODE-linux-x64.tar.xz" && rm "node-v$NODE-linux-x64.tar.xz"
fi
export PATH="$NODE_DIR/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_OPTIONS=--max-old-space-size=8192
node -v
[ -d "$ROOT/vscode" ] || git clone -q --depth 1 --branch "$TAG" https://github.com/microsoft/vscode.git "$ROOT/vscode"
node "$REPO/ide/build/prepare.mjs" brand "$ROOT/vscode"
[ "$STEP" = fetch ] && exit 0

for tool in g++ make pkg-config; do command -v "$tool" >/dev/null || { echo "$tool fehlt: apt-Pakete oben installieren"; exit 1; }; done
# Die Erweiterung ist reines JavaScript: unter Windows gebaut (ide/extension/out) und hier nur eingebaut.
# Kein npm ci hier, sonst landen Linux-Binaries von esbuild in ide/extension/node_modules.
cd "$ROOT/vscode"
corepack pnpm install --frozen-lockfile
corepack pnpm run gulp vscode-linux-x64-min
node "$REPO/ide/build/prepare.mjs" bundle "$ROOT/VSCode-linux-x64/resources/app"
corepack pnpm run gulp vscode-linux-x64-prepare-deb
corepack pnpm run gulp vscode-linux-x64-build-deb
find "$ROOT/vscode/.build/linux" -name "*.deb" -exec ls -la {} \;
