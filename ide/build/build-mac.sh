#!/usr/bin/env bash
# Baut Lenzo IDE für macOS (Apple Silicon: arm64, Intel: x64). Läuft nur auf einem Mac.
# Aufruf: bash ide/build/build-mac.sh [arm64|x64]
# Einmalig: Xcode Command Line Tools (xcode-select --install), Python 3, Git.
# Ohne Apple-Konto entsteht eine ad-hoc signierte App: läuft auf diesem Mac, auf anderen meldet Gatekeeper «nicht verifiziert».
# Für die Weitergabe signieren und notarisieren (Apple Developer Program):
#   MAC_SIGN_IDENTITY="Developer ID Application: Name (TEAMID)"  und  MAC_NOTARY_PROFILE=<Profil aus «xcrun notarytool store-credentials»>
set -euo pipefail
ARCH="${1:-arm64}"
TAG=1.147.0
NODE=24.22.1
ROOT="$HOME/lenzo-ide-build"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NODE_ARCH=$([ "$ARCH" = x64 ] && echo x64 || echo arm64)
NODE_DIR="$ROOT/tools/node-v$NODE-darwin-$NODE_ARCH"

mkdir -p "$ROOT/tools"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  cd "$ROOT/tools"
  curl -fsSLO "https://nodejs.org/dist/v$NODE/node-v$NODE-darwin-$NODE_ARCH.tar.gz"
  curl -fsSL "https://nodejs.org/dist/v$NODE/SHASUMS256.txt" | grep " node-v$NODE-darwin-$NODE_ARCH.tar.gz\$" | shasum -a 256 -c -
  tar xf "node-v$NODE-darwin-$NODE_ARCH.tar.gz" && rm "node-v$NODE-darwin-$NODE_ARCH.tar.gz"
fi
export PATH="$NODE_DIR/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_OPTIONS=--max-old-space-size=8192
[ -d "$ROOT/vscode" ] || git clone -q --depth 1 --branch "$TAG" https://github.com/microsoft/vscode.git "$ROOT/vscode"
node "$REPO/ide/build/prepare.mjs" brand "$ROOT/vscode"
[ -f "$REPO/ide/extension/out/extension.js" ] || (cd "$REPO/ide/extension" && npm ci && npm run build)

cd "$ROOT/vscode"
corepack pnpm install --frozen-lockfile
corepack pnpm run gulp "vscode-darwin-$ARCH-min"
APP="$ROOT/VSCode-darwin-$ARCH/Lenzo IDE.app"
node "$REPO/ide/build/prepare.mjs" bundle "$APP/Contents/Resources/app"

ENT="$ROOT/vscode/build/azure-pipelines/darwin/app-entitlements.plist"
if [ -n "${MAC_SIGN_IDENTITY:-}" ]; then
  codesign --force --deep --options runtime --timestamp --entitlements "$ENT" -s "$MAC_SIGN_IDENTITY" "$APP"
else
  codesign --force --deep -s - "$APP" # ad-hoc: nur für diesen Mac
fi
ZIP="$ROOT/LenzoIDE-darwin-$ARCH.zip"
ditto -c -k --keepParent "$APP" "$ZIP"
if [ -n "${MAC_SIGN_IDENTITY:-}" ] && [ -n "${MAC_NOTARY_PROFILE:-}" ]; then
  xcrun notarytool submit "$ZIP" --keychain-profile "$MAC_NOTARY_PROFILE" --wait
  xcrun stapler staple "$APP" && ditto -c -k --keepParent "$APP" "$ZIP"
fi
ls -la "$ZIP"
