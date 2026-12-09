#!/bin/sh
# Lenzo im Terminal installieren:  curl -fsSL https://lenzo.fun/install.sh | sh
#
# Lädt eine einzelne Datei (lenzo.mjs, alles drin, braucht nur Node 20), prüft ihre Prüfsumme und legt den
# Befehl «lenzo» in ~/.local/bin an. Keine Rechte als Administrator, keine Schlüssel, nichts im System.
# Nochmal ausführen aktualisiert Lenzo. Entfernen: rm -rf ~/.lenzo/bin ~/.local/bin/lenzo
set -eu

BASE="${LENZO_INSTALL_URL:-https://lenzo.fun}"
DIR="${LENZO_HOME:-$HOME/.lenzo}/bin"
BIN="${LENZO_BIN_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
fail() { printf 'lenzo: %s\n' "$*" >&2; exit 1; }

# Node 20 oder neuer
command -v node >/dev/null 2>&1 || fail "Node.js fehlt. Bitte Node 20 oder neuer installieren (https://nodejs.org) und nochmal starten."
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$major" -ge 20 ] 2>/dev/null || fail "Node $(node -v) ist zu alt, Lenzo braucht Node 20 oder neuer."

# Laden mit curl oder wget
fetch() {
  if command -v curl >/dev/null 2>&1; then curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then wget -qO "$2" "$1"
  else fail "Weder curl noch wget gefunden."
  fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM

say "Lenzo wird geladen ..."
fetch "$BASE/lenzo.mjs" "$tmp/lenzo.mjs" || fail "Download von $BASE/lenzo.mjs fehlgeschlagen."
fetch "$BASE/lenzo.mjs.sha256" "$tmp/lenzo.mjs.sha256" || fail "Prüfsumme nicht erreichbar."

want=$(cut -d' ' -f1 "$tmp/lenzo.mjs.sha256")
if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum "$tmp/lenzo.mjs" | cut -d' ' -f1)
elif command -v shasum >/dev/null 2>&1; then got=$(shasum -a 256 "$tmp/lenzo.mjs" | cut -d' ' -f1)
else got=$(node -e 'process.stdout.write(require("crypto").createHash("sha256").update(require("fs").readFileSync(process.argv[1])).digest("hex"))' "$tmp/lenzo.mjs")
fi
[ "$want" = "$got" ] || fail "Prüfsumme stimmt nicht, die Datei wurde nicht installiert."

mkdir -p "$DIR" "$BIN"
mv "$tmp/lenzo.mjs" "$DIR/lenzo.mjs"
chmod +x "$DIR/lenzo.mjs"
ln -sf "$DIR/lenzo.mjs" "$BIN/lenzo"

say "Lenzo $(node "$DIR/lenzo.mjs" --version) ist installiert: $BIN/lenzo"

case ":$PATH:" in
  *":$BIN:"*) ;;
  *) say ""
     say "$BIN ist noch nicht in deinem PATH. Füg diese Zeile in ~/.bashrc oder ~/.zshrc ein:"
     say "  export PATH=\"$BIN:\$PATH\"" ;;
esac

if ! command -v claude >/dev/null 2>&1 && ! command -v codex >/dev/null 2>&1; then
  say ""
  say "Lenzo arbeitet mit deinem Abo von Claude Code oder Codex. Installier eins davon und melde dich an:"
  say "  Claude Code: https://claude.com/claude-code"
  say "  Codex:       https://github.com/openai/codex"
fi

say ""
say "Start im Projektordner:  lenzo"
